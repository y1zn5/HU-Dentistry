import { it, expect, afterAll } from "vitest";
import Excel from "exceljs";
import request from "supertest";
import { randomUUID } from "node:crypto";
import argon from "argon2";
import sharp from "sharp";
import { app } from "../src/routes";
import {
  staffHost,
  staffOrigin,
  db,
  redis,
  otp,
  encrypt,
  env,
  identifier,
} from "../src/core";
import { allocate } from "../src/records";
import { queue } from "../src/batches";
import { initial, codeSchema } from "../../shared/rules";
import { manifest } from "../src/sheets";
if (
  !env.DATABASE_URL.endsWith("/hu_test") ||
  process.env.NODE_ENV === "production" ||
  new URL(env.DATABASE_URL).hostname !== "127.0.0.1"
)
  throw Error("Use isolated local hu_test");
const api = "/api/v1",
  http = request(app);
const post = (path: string, cookie = "") =>
  http
    .post(api + path)
    .set("Cookie", cookie)
    .set("Host", staffHost)
    .set("Origin", staffOrigin)
    .set("X-HU", "1");
const get = (path: string, cookie = "") =>
  http
    .get(api + path)
    .set(
      "Host",
      path.startsWith("/public/") ? new URL(env.ORIGIN).host : staffHost,
    )
    .set("Cookie", cookie);
const names: string[] = [];
async function account(role: string) {
  const login = randomUUID(),
    password = randomUUID(),
    token = otp(login);
  names.push(login);
  await db.employee.create({
    data: {
      login,
      role,
      hash: await argon.hash(password),
      secret: encrypt(token.secret.base32),
    },
  });
  const response = await post("/auth/login")
    .send({ login, password, token: token.generate() })
    .expect(200);
  return String(response.headers["set-cookie"]).split(";")[0];
}
afterAll(async () => {
  await db.employee.updateMany({
    where: { login: { in: names } },
    data: { enabled: false },
  });
  await queue.close();
  await redis.quit();
  await db.$disconnect();
});
it("secure format, normalization, collision retry", async () => {
  const codes = new Set(
    Array.from({ length: 10000 }, () => identifier("2026")),
  );
  expect(codes.size).toBe(10000);
  let retry = false;
  const code = await allocate("2026", async (v) => {
    if (!retry) {
      retry = true;
      throw { code: "P2002", meta: { target: ["code"] } };
    }
    return v;
  });
  expect(codeSchema.parse(" " + code.toLowerCase())).toBe(code);
  expect(codeSchema.safeParse("HU-123").success).toBe(false);
});
it("rejects duplicate filenames and incomplete rows", () => {
  expect(() => manifest([["filename"], ["a"]], {})).toThrow();
  expect(() =>
    manifest([["filename"], ["a"], ["a"]], {
      name: "Fictional",
      issued: "2026-01-01",
      type: "Other",
      title: "Test",
    }),
  ).toThrow(/duplicate/);
});
it("registers in parallel, protects private files, issues, replaces and revokes", async () => {
  const officer = await account("Officer"),
    approver = await account("Approver");
  const data = await sharp({
    create: { width: 1800, height: 1200, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  const m = {
    name: "Fictional Example",
    title: "Fictional workshop",
    type: "Other",
    issued: "2026-01-01",
    student: "PRIVATE",
  };
  await http
    .post(api + "/certificates")
    .set("Host", staffHost)
    .expect(403);
  await http
    .get(api + "/auth/me")
    .set("Host", new URL(env.ORIGIN).host)
    .set("Cookie", officer)
    .expect(404);
  await http
    .post(api + "/auth/login")
    .set("Host", staffHost)
    .set("Origin", env.ORIGIN)
    .set("X-HU", "1")
    .expect(403);
  await get("/certificates").expect(401);
  const ref = await post("/references", officer)
    .attach("file", data, "layout.png")
    .expect(200);
  await get("/references/" + ref.body.key + "/original", officer).expect(200);
  await post("/presets", officer)
    .send({ reference: ref.body.key, name: randomUUID(), placement: initial })
    .expect(200);
  console.log("Initial dataset", await db.certificate.count());
  const start = performance.now();
  const records = await Promise.all(
    [0, 1, 2].map(async (i) => {
      const res = await post("/certificates", officer)
        .field(
          "metadata",
          JSON.stringify(i === 2 ? { ...m, expires: "2026-01-02" } : m),
        )
        .attach("file", data, "test.png");
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      return res.body.code as string;
    }),
  );
  console.log("Register three ms", performance.now() - start);
  const lookup = (code: string) => get("/public/verify/" + code.toLowerCase());
  for (const code of records) {
    const path = "/certificates/" + code;
    expect((await lookup(code)).body.status).toBe("Not Found");
    await get(path + "/file/original").expect(401);
    await post(path + "/stamp", officer)
      .send({ placement: initial, confirmed: true, revision: 0 })
      .expect(200);
    expect((await lookup(code)).body).toEqual({ status: "Pending" });
    await post(path + "/activate", officer)
      .send({ confirmed: true, revision: 1 })
      .expect(403);
    await post(path + "/activate", approver)
      .send({ confirmed: true, revision: 1 })
      .expect(200);
  }
  const [first, second, expired] = records;
  expect((await lookup(expired)).body).toEqual({ status: "Expired" });
  const valid = await lookup(first);
  expect(valid.body.status).toBe("Valid");
  expect(valid.text).not.toContain("PRIVATE");
  const now = performance.now();
  for (let i = 0; i < 4; i++)
    await Promise.all(
      Array.from({ length: 8 }, () => lookup(first).expect(200)),
    );
  console.log("32 lookups concurrency 8 ms", performance.now() - now);
  await post("/certificates/" + first + "/replace", approver)
    .send({ confirmed: true, revision: 2, detail: second })
    .expect(200);
  await post("/certificates/" + second + "/revoke", approver)
    .send({ confirmed: true, revision: 2, detail: "PRIVATE" })
    .expect(200);
  expect((await lookup(first)).body).toEqual({ status: "Replaced" });
  expect((await lookup(second)).body).toEqual({ status: "Revoked" });
  const p = await post("/presets", officer)
    .send({ code: first, name: randomUUID(), placement: initial })
    .expect(200);
  const files = Array.from({ length: 12 }, (_, i) => "file" + i + ".png");
  const book = new Excel.Workbook();
  book
    .addWorksheet("Data")
    .addRows([
      ["filename", "name", "title", "type", "issued"],
      ...files.map((f, i) => [
        f,
        "Fictional " + i,
        "Sample",
        "Other",
        "2026-01-01",
      ]),
    ]);
  const b = await post("/batches", officer)
    .field("preset", p.body.key)
    .attach("file", Buffer.from(await book.xlsx.writeBuffer()), "test.xlsx")
    .expect(200);
  const path = "/batches/" + b.body.key;
  await post(path + "/process", officer)
    .send({ confirmed: true })
    .expect(400);
  for (const file of files.reverse())
    await post(path + "/upload", officer)
      .attach("file", data, file)
      .expect(200);
  const time = performance.now();
  await post(path + "/process", officer)
    .send({ confirmed: true })
    .expect(200);
  for (let i = 0; i < 110; i++) {
    const res = await get(path, officer);
    if (res.body.items.every((v: { state: string }) => v.state === "Pending"))
      break;
    await new Promise((r) => setTimeout(r, 400));
  }
  console.log("Batch twelve ms", performance.now() - time);
  await post(path + "/activate", approver)
    .send({ confirmed: true })
    .expect(200);
  await get(path + "/export", officer).expect(200);
  await get(path + "/export?format=csv", officer).expect(200);
  await get("/certificates?format=xlsx", officer).expect(403);
  const auditor = await account("Auditor");
  await get("/certificates?format=xlsx", auditor).expect(200);
  await get("/audit", auditor).expect(200);
  await get("/certificates/" + first + "/file/original", auditor).expect(403);
  await Promise.all(Array.from({ length: 60 }, () => lookup(first)));
  await lookup(first).expect(429);
  await redis.del("limit:verify:::ffff:127.0.0.1", "limit:verify:127.0.0.1");
  await post("/auth/logout", officer).send({}).expect(200);
  await get("/certificates", officer).expect(401);
}, 90000);
