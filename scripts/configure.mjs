import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
const secret = () => randomBytes(32).toString("hex");
const pg = secret(),
  redis = secret();
const test = process.argv.includes("--test");
writeFileSync(
  ".env",
  [
    "POSTGRES_PASSWORD=" + pg,
    "REDIS_PASSWORD=" + redis,
    "RUNTIME_PASSWORD=" + secret(),
    "KEY=" + secret(),
    "DATABASE_URL=postgresql://hu:" +
      pg +
      "@127.0.0.1:55439/" +
      (test ? "hu_test" : "hu_dev"),
    "REDIS_URL=redis://:" + redis + "@127.0.0.1:56389",
    "ORIGIN=http://localhost:5173",
    "VERIFY_ORIGIN=https://example.invalid",
    "MAX_MB=15",
    "DOMAIN=",
    "",
  ].join("\n"),
  { flag: "wx", mode: 0o600 },
);
