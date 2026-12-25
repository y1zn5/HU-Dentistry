import { app } from "./routes";
import { db, redis, log, prod } from "./core";
import { queue } from "./batches";
const server = app.listen(3000, prod ? "0.0.0.0" : "127.0.0.1", () =>
  log.info("API listening on 3000"),
);
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () =>
    server.close(async () => {
      await queue.close();
      await redis.quit();
      await db.$disconnect();
    }),
  );
