import "./accounts";
import "./batches";
import { route, finish, app } from "./http";
import {
  codeSchema,
  metadata,
  layout,
  field,
  dimensions,
  warning,
} from "../../shared/rules";
import { db, audit, today, ensure } from "./core";
import { register, view, values, finalize, transition } from "./records";
import { qr } from "./documents";
import { processFile } from "./isolate";
import { digest } from "./core";
import { get, put } from "./storage";
import QRCode from "qrcode";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { spreadsheet } from "./sheets";
const record = (id: unknown) =>
  db.certificate.findUniqueOrThrow({ where: { code: codeSchema.parse(id) } });
const page = z.coerce.number().int().min(1).max(1000000).default(1);
function filter(state?: string): Prisma.CertificateWhereInput {
  if (state === "Expired") return { state: "Active", expires: { lt: today() } };
  if (state === "Active")
    return {
      state: "Active",
      OR: [{ expires: null }, { expires: { gte: today() } }],
    };
  return {
    state: z
      .enum(["Draft", "Pending", "Replaced", "Revoked"])
      .optional()
      .parse(state),
  };
}
route("get", "/certificates", "", async (r, s, a) => {
  const { q, state, format, ...params } = z
    .object({
      q: field.optional(),
      state: field.optional(),
      type: field.optional(),
      issued: field.optional(),
      qualification: field.optional(),
      graduation: field.optional(),
      batch: z.uuid().optional(),
      page,
      format: z.enum(["csv", "xlsx"]).optional(),
    })
    .strict()
    .parse(r.query);
  const { page: n, ...rest } = params;
  const where: Prisma.CertificateWhereInput = {
    ...rest,
    ...filter(state),
    ...(q
      ? {
          AND: [
            {
              OR: [
                { code: q.toUpperCase() },
                { name: { contains: q, mode: "insensitive" } },
              ],
            },
          ],
        }
      : {}),
  };
  if (format) ensure(a.grants.includes("reports"), "Forbidden", 403);
  const rows = await db.certificate.findMany({
    where,
    orderBy: [{ created: "desc" }, { code: "asc" }],
    take: 20,
    skip: (n - 1) * 20,
  });
  if (format) {
    await audit(db, a, "Report export", undefined, format + " page " + n);
    return spreadsheet(s, format, [
      ["code", "name", "title", "issued", "status", "url"],
      ...rows.map((c) => [
        c.code,
        c.name,
        c.title,
        c.issued,
        view(c).status,
        c.url,
      ]),
    ]);
  }
  return {
    items: rows.map(view),
    count: await db.certificate.count({ where }),
  };
});
route(
  "post",
  "/certificates",
  "write",
  async (r, s, a) => {
    ensure(r.file, "File required");
    return view(
      await register(
        a,
        r.file.buffer,
        metadata.parse(JSON.parse(r.body.metadata)),
      ),
    );
  },
  true,
);
route("get", "/certificates/:code", "", async (r) => {
  const c = await record(r.params.code);
  return {
    ...view(c),
    events: await db.event.findMany({
      where: { target: c.code },
      select: { action: true, created: true },
      orderBy: { created: "desc" },
      take: 100,
    }),
  };
});
route("patch", "/certificates/:code", "write", async (r, s, a) => {
  const c = await record(r.params.code),
    m = metadata.parse(r.body.metadata);
  ensure(
    !c.batch && m.issued.slice(0, 4) === c.issued.slice(0, 4),
    "Cannot change issuance year or batch metadata",
  );
  await db.$transaction(async (t) => {
    await t.certificate.update({
      where: {
        code: c.code,
        state: "Draft",
        revision: z.int().parse(r.body.revision),
      },
      data: { ...values(m), revision: { increment: 1 }, preparer: a.id },
    });
    await audit(t, a, "Metadata updated", c.code);
  });
});
route("post", "/certificates/:code/stamp", "write", async (r, s, a) => {
  const c = await record(r.params.code);
  const m = z
    .object({
      revision: z.int(),
      confirmed: z.literal(true),
      placement: layout,
      preset: z.uuid().optional(),
    })
    .parse(r.body);
  ensure(!c.batch && m.revision === c.revision, "Reload document", 409);
  return view(await finalize(a, c, m.placement, m.preset));
});
for (const op of ["activate", "revoke", "replace"] as const)
  route("post", "/certificates/:code/" + op, "approve", async (r, s, a) => {
    const c = await record(r.params.code);
    const m = z
      .object({
        confirmed: z.literal(true),
        revision: z.int(),
        detail: field.optional(),
      })
      .parse(r.body);
    ensure(c.revision === m.revision, "Review current version", 409);
    if (op === "activate") {
      ensure(c.final && c.finalHash);
      await get(c.final, c.finalHash);
    }
    await db.$transaction((t) => transition(t, a, c, op, m.detail), {
      isolationLevel: "Serializable",
    });
  });
route("get", "/certificates/:code/file/:asset", "files", async (r, s, a) => {
  const c = await record(r.params.code),
    asset = z
      .enum(["original", "final", "png", "svg", "pdf"])
      .parse(r.params.asset);
  await audit(db, a, "File access", c.code, asset);
  if (asset === "png" || asset === "svg")
    return s
      .type(asset)
      .send(
        asset === "png"
          ? await qr(c.url)
          : await QRCode.toString(c.url, {
              type: "svg",
              margin: 4,
              errorCorrectionLevel: "Q",
            }),
      );
  const original = asset === "original",
    d = dimensions.parse(c.dimensions);
  if (!original && c.state === "Pending")
    ensure(a.grants.includes("approve"), "Awaiting activation", 403);
  const key = original ? c.original : c.final,
    hash = original ? c.originalHash : c.finalHash;
  ensure(key && hash, "File unavailable", 404);
  const data = await get(key, hash);
  if (asset === "pdf" && d.format !== "pdf") {
    const { PDFDocument } = await import("pdf-lib"),
      pdf = await PDFDocument.create();
    pdf
      .addPage([d.w, d.h])
      .drawImage(await pdf.embedPng(data), {
        x: 0,
        y: 0,
        width: d.w,
        height: d.h,
      });
    return s.type("pdf").send(Buffer.from(await pdf.save()));
  }
  s.type(d.format === "pdf" ? "pdf" : original ? d.format : "png").send(data);
});
route(
  "post",
  "/references",
  "write",
  async (r, s, a) => {
    ensure(r.file);
    const data = r.file.buffer,
      d = await processFile("inspect", data),
      file = await put("reference", data);
    return db.$transaction(async (tx) => {
      const ref = await tx.reference.create({
        data: { dimensions: d, file, hash: digest(data) },
      });
      await audit(tx, a, "Reference uploaded", undefined, ref.key);
      return { key: ref.key, dimensions: d };
    });
  },
  true,
);
route("get", "/references/:key/:asset", "files", async (r, s, a) => {
  const ref = await db.reference.findUniqueOrThrow({
    where: { key: z.uuid().parse(r.params.key) },
  });
  await audit(db, a, "Reference preview", undefined, ref.key);
  if (r.params.asset === "png")
    return s
      .type("png")
      .send(
        await qr(
          "https://example.invalid/verify/HU-DENT-2026-0000000000000000",
        ),
      );
  ensure(r.params.asset === "original");
  s.type(dimensions.parse(ref.dimensions).format).send(
    await get(ref.file, ref.hash),
  );
});
route("get", "/presets", "", async () =>
  db.preset.findMany({
    where: { archived: false },
    omit: { author: true },
    orderBy: { created: "desc" },
  }),
);
route("post", "/presets", "write", async (r, s, a) => {
  const { name, placement, code, reference } = z
    .object({
      name: field,
      placement: layout,
      code: codeSchema.optional(),
      reference: z.uuid().optional(),
    })
    .parse(r.body);
  ensure(Boolean(code) !== Boolean(reference));
  const d = dimensions.parse(
    reference
      ? (await db.reference.findUniqueOrThrow({ where: { key: reference } }))
          .dimensions
      : (await record(code)).dimensions,
  );
  ensure(!warning(placement, d), "Invalid placement");
  return db.$transaction(async (t) => {
    const last = await t.preset.findFirst({
      where: { name },
      orderBy: { version: "desc" },
    });
    const p = await t.preset.create({
      data: {
        name,
        reference,
        version: (last?.version ?? 0) + 1,
        placement,
        dimensions: d,
        author: a.id,
      },
    });
    await audit(t, a, "Preset version saved", code, name + " v" + p.version);
    return { key: p.key };
  });
});
route("post", "/presets/:key/archive", "write", async (r, s, a) => {
  const key = z.uuid().parse(r.params.key);
  await db.$transaction(async (t) => {
    await t.preset.update({ where: { key }, data: { archived: true } });
    await audit(t, a, "Preset archived", undefined, key);
  });
});
route("get", "/reports", "", async (r, s, a) => {
  const counts = await Promise.all(
    [
      "Total",
      "Draft",
      "Pending",
      "Active",
      "Expired",
      "Revoked",
      "Replaced",
      "This month",
    ].map(async (k) => [
      k,
      await db.certificate.count({
        where:
          k === "Total"
            ? {}
            : k === "This month"
              ? { issued: { startsWith: today().slice(0, 7) } }
              : filter(k),
      }),
    ]),
  );
  return {
    counts: Object.fromEntries(counts),
    statistics: a.grants.includes("reports")
      ? await db.statistic.findMany({ orderBy: { day: "desc" }, take: 30 })
      : [],
  };
});
route("get", "/audit", "audit", async (r) =>
  db.event.findMany({
    take: 30,
    skip: (page.parse(r.query.page) - 1) * 30,
    orderBy: { created: "desc" },
    select: {
      action: true,
      created: true,
      user: { select: { login: true } },
      detail: true,
      target: true,
      request: true,
    },
  }),
);
finish();
export { app };
