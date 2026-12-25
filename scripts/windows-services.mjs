import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { PrismaClient } from "@prisma/client";
import { Redis } from "ioredis";
import { resolve } from "node:path";
process.loadEnvFile();
const pg = resolve("node_modules/@embedded-postgres/windows-x64/native/bin");
const dist = resolve(".local/Redis-8.12.2-Windows-x64-msys2");
if (
  !existsSync(".local/db/PG_VERSION") ||
  !existsSync(".local/redis.conf") ||
  !existsSync(dist + "/redis-server.exe")
)
  throw Error(
    "Local service files required. Use compose.dev.yml for fresh checkouts.",
  );
if (process.argv[2] === "stop") {
  const result = spawnSync(
    dist + "/redis-cli.exe",
    ["-p", "56389", "shutdown", "save"],
    {
      env: { ...process.env, REDISCLI_AUTH: process.env.REDIS_PASSWORD },
      windowsHide: true,
      stdio: "inherit",
    },
  );
  if (existsSync(".local/db/postmaster.pid"))
    process.exitCode = spawnSync(
      pg + "/pg_ctl.exe",
      ["-D", ".local/db", "stop", "-m", "fast"],
      { windowsHide: true, stdio: "inherit" },
    ).status;
  if (result.status) process.exitCode = 1;
} else {
  function start(executable, args, file) {
    // Give PostgreSQL a hidden console that its workers can inherit.
    // A detached process without a console lets Windows create one per worker.
    const launch = spawnSync(
      resolve(
        process.env.SystemRoot,
        "System32/WindowsPowerShell/v1.0/powershell.exe",
      ),
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "$ErrorActionPreference='Stop'; Start-Process -WindowStyle Hidden -FilePath $env:HU_EXE -ArgumentList $env:HU_ARGS -WorkingDirectory $env:HU_ROOT -RedirectStandardOutput $env:HU_OUT -RedirectStandardError $env:HU_ERR",
      ],
      {
        windowsHide: true,
        encoding: "utf8",
        stdio: "ignore",
        env: {
          ...process.env,
          HU_EXE: executable,
          HU_ARGS: args.join(" "),
          HU_ROOT: process.cwd(),
          HU_OUT: resolve(".local", file + ".stdout.log"),
          HU_ERR: resolve(".local", file + ".log"),
        },
      },
    );
    if (launch.status !== 0) throw launch.error || new Error(launch.stderr);
  }
  if (
    spawnSync(pg + "/pg_ctl.exe", ["-D", ".local/db", "status"], {
      windowsHide: true,
      stdio: "ignore",
    }).status === 3
  )
    start(
      pg + "/postgres.exe",
      ["-D", ".local/db", "-p", "55439", "-h", "127.0.0.1"],
      "postgres",
    );
  const check = spawnSync(dist + "/redis-cli.exe", ["-p", "56389", "ping"], {
    env: { ...process.env, REDISCLI_AUTH: process.env.REDIS_PASSWORD },
    windowsHide: true,
    encoding: "utf8",
  });
  if (!check.stdout?.includes("PONG"))
    start(dist + "/redis-server.exe", [".local/redis.conf"], "redis");
  await wait(3000);
  const redis = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1 });
  const db = new PrismaClient();
  try {
    console.log(
      await redis.ping(),
      await db.certificate.count(),
      "development certificates",
    );
  } finally {
    redis.disconnect();
    await db.$disconnect();
  }
}
