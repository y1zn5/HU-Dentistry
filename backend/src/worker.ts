import { Worker } from "bullmq";
import { db, env, ensure, log, redis } from "./core";
import { layout } from "../../shared/rules";
import { finalize } from "./records";
const worker = new Worker(
  "stamp",
  async (job) => {
    const code = job.data.code;
    const c = await db.certificate.findUniqueOrThrow({
      where: { code },
      include: {
        group: {
          include: { employee: { include: { policy: true } }, layout: true },
        },
      },
    });
    if (c.state !== "Draft") return;
    try {
      const b = c.group;
      ensure(
        b?.confirmed &&
          b.employee.enabled &&
          b.employee.policy.grants.includes("write"),
      );
      await finalize(
        {
          id: b.owner,
          login: b.employee.login,
          grants: b.employee.policy.grants,
          request: code,
        },
        c,
        layout.parse(b.layout.placement),
        b.preset,
      );
    } catch (e) {
      if (job.attemptsMade >= 2)
        await db.certificate.updateMany({
          where: { code, state: "Draft" },
          data: { error: "Stamping failed" },
        });
      throw e;
    }
  },
  { connection: { url: env.REDIS_URL }, concurrency: 2 },
);
worker.on("failed", (j) => log.error({ id: j?.id }, "Stamp failed"));
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    await worker.close();
    await db.$disconnect();
    await redis.quit();
  });
