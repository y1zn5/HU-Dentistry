import type { Certificate, Prisma } from "@prisma/client";
import {
  metadata,
  dimensions,
  compatible,
  warning,
  layout,
  codeSchema,
  type Meta,
  type Layout,
} from "../../shared/rules";
import {
  audit,
  db,
  digest,
  ensure,
  env,
  identifier,
  Problem,
  today,
  type Actor,
  type Tx,
} from "./core";
import { get, put, discardUncommitted } from "./storage";
import { processFile } from "./isolate";
import { qr } from "./documents";
export const status = (c: Pick<Certificate, "state" | "expires">) =>
  c.state === "Active" && c.expires && c.expires < today()
    ? "Expired"
    : c.state;
export function values(m: Meta) {
  const {
    name,
    title,
    type,
    issued,
    expires,
    qualification,
    graduation,
    ...extra
  } = m;
  return {
    name,
    title,
    type,
    issued,
    expires: expires ?? null,
    qualification: qualification ?? null,
    graduation: graduation ?? null,
    extra,
  };
}
export function meta(c: Certificate) {
  return metadata.parse({
    name: c.name,
    title: c.title,
    type: c.type,
    issued: c.issued,
    expires: c.expires ?? undefined,
    qualification: c.qualification ?? undefined,
    graduation: c.graduation ?? undefined,
    ...(c.extra as object),
  });
}
export function view(c: Certificate) {
  return {
    ...meta(c),
    code: c.code,
    url: c.url,
    status: status(c),
    dimensions: c.dimensions,
    placement: c.placement,
    preset: c.preset,
    successor: c.successor,
    revision: c.revision,
    batch: c.batch,
    filename: c.filename,
    error: c.error,
    created: c.created,
  };
}
export function publicView(c: Certificate | null) {
  if (!c || c.state === "Draft") return { status: "Not Found" };
  if (status(c) !== "Active") return { status: status(c) };
  const {
    name,
    title,
    type,
    issued,
    expires,
    qualification,
    graduation,
    completion,
    program,
    arabic,
    hours,
    institution,
    faculty,
  } = meta(c);
  return {
    status: "Valid",
    code: c.code,
    name,
    title,
    type,
    issued,
    expires,
    qualification,
    graduation,
    completion,
    program,
    arabic,
    hours,
    institution,
    faculty,
  };
}
export async function allocate<T>(
  year: string,
  create: (code: string) => Promise<T>,
) {
  for (let i = 0; i < 5; i++)
    try {
      return await create(identifier(year));
    } catch (e) {
      if (!(
        e &&
        typeof e === "object" &&
        "code" in e &&
        e.code === "P2002" &&
        "meta" in e &&
        /\b(code|url)\b/.test(JSON.stringify(e.meta))
      ))
        throw e;
    }
  throw new Problem("Identifier unavailable", 503);
}
export async function register(
  a: Actor,
  data: Buffer,
  m: Meta,
  batch?: string,
  filename?: string,
) {
  ensure(await db.kind.findUnique({ where: { name: m.type } }), "Unknown type");
  const d = await processFile("inspect", data);
  if (batch) {
    const b = await db.batch.findUniqueOrThrow({
      where: { key: batch },
      include: { layout: true },
    });
    ensure(
      !b.confirmed &&
        b.owner === a.id &&
        compatible(d, dimensions.parse(b.layout.dimensions)) &&
        !warning(layout.parse(b.layout.placement), d),
      "Preset mismatch or closed batch",
    );
  }
  const original = await put("original", data);
  try {
    return await allocate(m.issued.slice(0, 4), async (code) => {
      const url = env.VERIFY_ORIGIN + "/verify/" + code;
      await qr(url);
      return db.$transaction(async (t) => {
        const c = await t.certificate.create({
          data: {
            ...values(m),
            preparer: a.id,
            batch,
            filename,
            code,
            url,
            original,
            originalHash: digest(data),
            dimensions: d,
          },
        });
        await audit(t, a, "Upload, ID and QR registration", code, batch);
        return c;
      });
    });
  } catch (e) {
    if (!(await db.certificate.count({ where: { original } })))
      await discardUncommitted(original);
    throw e;
  }
}
export async function finalize(
  a: Actor,
  c: Certificate,
  p: Layout,
  preset?: string,
) {
  ensure(c.state === "Draft", "Already submitted", 409);
  const d = dimensions.parse(c.dimensions),
    error = warning(p, d);
  ensure(!error, error);
  if (preset) {
    const v = await db.preset.findUniqueOrThrow({ where: { key: preset } });
    ensure(
      (!v.archived || c.batch) && compatible(d, dimensions.parse(v.dimensions)),
      "Preset mismatch",
    );
  }
  meta(c);
  const output = await processFile(
    "stamp",
    await get(c.original, c.originalHash),
    c.code,
    c.url,
    p,
  );
  const final = await put("final", output);
  try {
    return await db.$transaction(async (t) => {
      const updated = await t.certificate.update({
        where: { code: c.code, state: "Draft", revision: c.revision },
        data: {
          preparer: a.id,
          placement: p,
          preset,
          final,
          finalHash: digest(output),
          state: "Pending",
          revision: { increment: 1 },
          error: null,
        },
      });
      await audit(t, a, "Metadata confirmed and stamped", c.code, preset);
      return updated;
    });
  } catch (e) {
    if (!(await db.certificate.count({ where: { final } })))
      await discardUncommitted(final);
    throw e;
  }
}
export async function transition(
  t: Tx,
  a: Actor,
  c: Certificate,
  action: "activate" | "revoke" | "replace",
  detail?: string,
) {
  ensure(a.grants.includes("approve"), "Forbidden", 403);
  const data: Prisma.CertificateUpdateInput = { revision: { increment: 1 } };
  if (action === "activate") {
    ensure(
      c.state === "Pending" && c.final && c.finalHash && c.placement,
      "Pending document required",
      409,
    );
    ensure(
      c.preparer !== a.id ||
        !(await t.settings.findUniqueOrThrow({ where: { key: "main" } }))
          .separate,
      "Requires another approver",
      403,
    );
    ensure(!warning(layout.parse(c.placement), dimensions.parse(c.dimensions)));
    data.state = "Active";
    data.snapshot = {
      ...meta(c),
      code: c.code,
      url: c.url,
      placement: c.placement,
      hash: c.finalHash,
      approver: a.login,
      time: new Date().toISOString(),
    };
  } else {
    ensure(c.state === "Active", "Active record required", 409);
    if (action === "replace") {
      const other = await t.certificate.findUniqueOrThrow({
        where: { code: codeSchema.parse(detail) },
      });
      ensure(
        other.issued >= c.issued &&
          other.code !== c.code &&
          status(other) === "Active",
        "Choose another valid certificate",
      );
      data.state = "Replaced";
      data.replacement = { connect: { code: other.code } };
    } else {
      ensure(detail?.trim(), "Reason required");
      data.state = "Revoked";
    }
  }
  await t.certificate.update({
    where: { code: c.code, revision: c.revision, state: c.state },
    data,
  });
  await audit(t, a, action, c.code, detail);
}
