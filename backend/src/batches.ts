import { Queue } from "bullmq";
import { z } from "zod";
import archiver from "archiver";
import { once } from "node:events";
import { db, env, ensure, audit } from "./core";
import { route } from "./http";
import { processFile } from "./isolate";
import { headers, manifest, spreadsheet } from "./sheets";
import { metadata, dimensions } from "../../shared/rules";
import { register, transition, status } from "./records";
import { get } from "./storage";
export const queue = new Queue("stamp", { connection: { url: env.REDIS_URL } });
const rows = z.array(z.object({ filename: z.string(), metadata }));
const batch = (key: unknown) =>
  db.batch.findUniqueOrThrow({ where: { key: z.uuid().parse(key) } });
route("get", "/template", "write", async (r, s) =>
  spreadsheet(s, "csv", [headers]),
);
route(
  "post",
  "/batches",
  "write",
  async (r, s, a) => {
    ensure(r.file && r.file.size <= 2097152, "Select a spreadsheet under 2 MB");
    const preset = z.uuid().parse(r.body.preset);
    await db.preset.findUniqueOrThrow({
      where: { key: preset, archived: false },
    });
    const items = manifest(
      await processFile("sheet", r.file.buffer),
      z.record(z.string(), z.string()).parse(JSON.parse(r.body.common || "{}")),
    );
    return db.$transaction(async (t) => {
      const b = await t.batch.create({
        data: { manifest: items, preset, owner: a.id },
      });
      await audit(t, a, "Batch created", undefined, b.key);
      return { key: b.key };
    });
  },
  true,
);
route("get", "/batches", "", async () =>
  db.batch.findMany({
    orderBy: { created: "desc" },
    take: 50,
    select: {
      key: true,
      created: true,
      confirmed: true,
      _count: { select: { records: true } },
    },
  }),
);
route("get", "/batches/:key", "", async (r) => {
  const b = await batch(r.params.key);
  const records = await db.certificate.findMany({
    where: { batch: b.key },
    select: { code: true, filename: true, state: true, error: true },
  });
  const map = new Map(records.map((c) => [c.filename, c]));
  return {
    confirmed: b.confirmed,
    preset: b.preset,
    items: rows
      .parse(b.manifest)
      .map((m) => ({ ...m, ...map.get(m.filename) })),
  };
});
route(
  "post",
  "/batches/:key/upload",
  "write",
  async (r, s, a) => {
    const b = await batch(r.params.key);
    ensure(a.id === b.owner && !b.confirmed && r.file, "Batch unavailable");
    const item = (b.manifest as unknown as z.infer<typeof rows>).find(
      (m) =>
        m.filename ===
        Buffer.from(r.file!.originalname, "latin1").toString("utf8"),
    );
    ensure(item, "Filename not listed");
    return {
      code: (
        await register(a, r.file.buffer, item.metadata, b.key, item.filename)
      ).code,
    };
  },
  true,
);
route("post", "/batches/:key/process", "write", async (r, s, a) => {
  const b = await batch(r.params.key);
  ensure(a.id === b.owner && r.body.confirmed === true);
  const records = await db.certificate.findMany({
    where: { batch: b.key },
    select: { code: true, state: true },
  });
  ensure(records.length === rows.parse(b.manifest).length, "Missing files");
  await db.$transaction(async (t) => {
    await t.batch.update({ where: { key: b.key }, data: { confirmed: true } });
    await audit(t, a, "Batch matches confirmed", undefined, b.key);
  });
  await queue.addBulk(
    records
      .filter((c) => c.state === "Draft")
      .map((c) => ({
        name: "stamp",
        data: { code: c.code },
        opts: {
          jobId: c.code,
          attempts: 3,
          backoff: { type: "exponential", delay: 2000 },
          removeOnFail: true,
          removeOnComplete: true,
        },
      })),
  );
});
route("post", "/batches/:key/activate", "approve", async (r, s, a) => {
  const b = await batch(r.params.key);
  ensure(b.confirmed && r.body.confirmed === true);
  const records = await db.certificate.findMany({ where: { batch: b.key } });
  ensure(
    records.length === rows.parse(b.manifest).length &&
      records.every((c) => c.state === "Pending" || c.state === "Active"),
    "Resolve failures first",
  );
  for (const c of records)
    if (c.state === "Pending") {
      await get(c.final!, c.finalHash!);
      await db.$transaction((t) => transition(t, a, c, "activate"), {
        isolationLevel: "Serializable",
      });
    }
  await audit(db, a, "Batch activated", undefined, b.key);
});
route("get", "/batches/:key/export", "files", async (r, s, a) => {
  const b = await batch(r.params.key);
  const records = await db.certificate.findMany({ where: { batch: b.key } });
  ensure(
    records.length && records.every((c) => status(c) === "Active"),
    "Active documents required",
  );
  await audit(db, a, "Batch export", undefined, b.key);
  if (r.query.format === "csv")
    return spreadsheet(s, "csv", [
      ["filename", "code", "url"],
      ...records.map((c) => [c.filename!, c.code, c.url]),
    ]);
  s.attachment("certificates.zip");
  const zip = archiver("zip", { store: true });
  zip.on("error", () => s.destroy());
  zip.pipe(s);
  for (const c of records) {
    if (s.destroyed) {
      zip.abort();
      return;
    }
    const data = await get(c.final!, c.finalHash!),
      entry = once(zip, "entry");
    zip.append(data, {
      name:
        c.code +
        (dimensions.parse(c.dimensions).format === "pdf" ? ".pdf" : ".png"),
    });
    await entry;
  }
  await zip.finalize();
});
