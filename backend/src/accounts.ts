import argon from "argon2";
import { z } from "zod";
import { route } from "./http";
import { db, login, password, otp, encrypt, audit, ensure } from "./core";
import { field } from "../../shared/rules";
const role = z.enum(["Super", "Officer", "Approver", "Auditor"]);
route("get", "/employees", "manage", async () => ({
  users: await db.employee.findMany({
    select: { login: true, role: true, enabled: true },
    orderBy: { login: "asc" },
  }),
  roles: await db.role.findMany(),
}));
route("post", "/employees", "manage", async (r, s, a) => {
  const m = z.object({ login, password, role }).parse(r.body),
    token = otp(m.login),
    hash = await argon.hash(m.password);
  await db.$transaction(async (t) => {
    await t.employee.create({
      data: {
        login: m.login,
        role: m.role,
        hash,
        secret: encrypt(token.secret.base32),
      },
    });
    await audit(t, a, "Created employee", undefined, m.login + " " + m.role);
  });
  return { enrollment: token.toString() };
});
route("patch", "/employees", "manage", async (r, s, a) => {
  const m = z.object({ login, role, enabled: z.boolean() }).parse(r.body);
  ensure(m.login !== a.login, "Cannot change your own account");
  await db.$transaction(async (t) => {
    await t.employee.update({
      where: { login: m.login },
      data: { ...m, version: { increment: 1 } },
    });
    await audit(t, a, "Account updated", undefined, JSON.stringify(m));
  });
});
route("patch", "/roles", "manage", async (r, s, a) => {
  const m = z
    .object({
      role,
      grants: z
        .array(z.enum(["write", "approve", "files", "reports", "audit"]))
        .max(5),
    })
    .parse(r.body);
  ensure(m.role !== "Super");
  ensure(
    m.grants.includes("files") ||
      !m.grants.some((g) => g === "write" || g === "approve"),
    "File access required to review documents",
  );
  await db.$transaction(async (t) => {
    await t.role.update({
      where: { name: m.role },
      data: { grants: m.grants },
    });
    await audit(t, a, "Permissions", undefined, JSON.stringify(m));
  });
});
route("patch", "/settings", "manage", async (r, s, a) => {
  const data = z.object({ separate: z.boolean(), zone: field }).parse(r.body);
  ensure(
    Intl.supportedValuesOf("timeZone").includes(data.zone) ||
      data.zone === "UTC",
    "Invalid timezone",
  );
  await db.$transaction(async (t) => {
    await t.settings.update({ where: { key: "main" }, data });
    await audit(t, a, "Settings", undefined, JSON.stringify(data));
  });
});
route("post", "/types", "manage", async (r, s, a) => {
  const name = field.parse(r.body.name);
  await db.$transaction(async (t) => {
    await t.kind.create({ data: { name } });
    await audit(t, a, "Certificate type created", undefined, name);
  });
});
