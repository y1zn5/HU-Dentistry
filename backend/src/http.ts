import express, {
  type RequestHandler,
  type ErrorRequestHandler,
  type Request,
  type Response,
} from "express";
import helmet from "helmet";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import multer from "multer";
import argon from "argon2";
import swagger from "swagger-ui-express";
import {
  db,
  redis,
  env,
  staffOrigin,
  staffHost,
  prod,
  otp,
  ensure,
  Problem,
  login,
  digest,
  audit,
  log,
  today,
  type Actor,
} from "./core";
import { publicView } from "./records";
import { codeSchema } from "../../shared/rules";
export const app = express(),
  api = express.Router();
app.disable("x-powered-by");
if (prod) app.set("trust proxy", 1);
app.use(
  helmet({ referrerPolicy: { policy: "no-referrer" } }),
  (req, res, next) => {
    res.set({
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    });
    res.locals.request = randomUUID();
    const publicRequest =
      req.method === "GET" &&
      (req.path === "/api/v1/health" ||
        /^\/api\/v1\/public\/verify\/[^/]+$/.test(req.path));
    const localDocs =
      !prod && (req.path.startsWith("/docs") || req.path === "/openapi.json");
    if (
      !publicRequest &&
      !localDocs &&
      req.get("host")?.toLowerCase() !== staffHost
    )
      throw new Problem("Not found", 404);
    if (
      req.method !== "GET" &&
      (req.get("origin") !== staffOrigin || req.get("x-hu") !== "1")
    )
      throw new Problem("Origin check failed", 403);
    next();
  },
  express.json({ limit: "64kb" }),
);
app.use("/api/v1", api);
async function limit(key: string, n: number, seconds = 60) {
  const used = await redis.eval(
    "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",
    1,
    "limit:" + key,
    seconds,
  );
  ensure(Number(used) <= n, "Too many requests", 429);
}
let uploads = 0;
const paths: Record<string, Record<string, unknown>> = {};
export function route(
  method: "get" | "post" | "patch",
  path: string,
  grant: string,
  handler: (r: Request, s: Response, a: Actor) => Promise<unknown>,
  upload = false,
) {
  const spec = path.replace(/:(\w+)/g, "{$1}");
  paths[spec] ??= {};
  paths[spec][method] = {
    summary: method + " " + path + " · " + grant,
    parameters: [...path.matchAll(/:(\w+)/g)].map((m) => ({
      in: "path",
      name: m[1],
      required: true,
      schema: { type: "string" },
    })),
    responses: {
      200: { description: "Success" },
      400: { description: "Validation failed" },
      403: { description: "Access denied" },
    },
  };
  const guard: RequestHandler = async (r, s, next) => {
    if (grant !== "public") {
      const token = r.headers.cookie?.match(
        /(?:^|; )hu=([a-f0-9]{64})(?:;|$)/,
      )?.[1];
      ensure(token, "Sign in required", 401);
      const key = "session:" + digest(token),
        raw = await redis.get(key);
      ensure(raw, "Session expired", 401);
      const [id, version] = raw.split(":");
      const user = await db.employee.findUnique({
        where: { id },
        include: { policy: true },
      });
      ensure(
        user?.enabled && String(user.version) === version,
        "Session expired",
        401,
      );
      s.locals.actor = {
        id,
        login: user.login,
        grants: user.policy.grants,
        request: s.locals.request,
      };
      ensure(!grant || user.policy.grants.includes(grant), "Forbidden", 403);
      s.locals.key = key;
      await limit(id, 300);
      if (upload) {
        await limit("uploads:" + id, 120);
        ensure(uploads < 4, "Upload capacity reached", 503);
        uploads++;
        s.once("close", () => uploads--);
      }
    }
    next();
  };
  api[method](
    path,
    guard,
    ...(upload
      ? [
          multer({
            limits: {
              fileSize: env.MAX_MB * 1048576,
              files: 1,
              fields: 5,
              fieldSize: 65536,
            },
          }).single("file"),
        ]
      : []),
    async (r, s) => {
      const result = await handler(r, s, s.locals.actor);
      if (!s.headersSent) s.json(result ?? { ok: true });
    },
  );
}
route("get", "/health", "public", async () => {
  await db.$queryRaw`SELECT 1`;
  await redis.ping();
});
route("get", "/public/verify/:code", "public", async (r) => {
  await limit("verify:" + r.ip, 60);
  const id = codeSchema.safeParse(r.params.code);
  const result = publicView(
    id.success
      ? await db.certificate.findUnique({ where: { code: id.data } })
      : null,
  );
  const key = { day: today(), status: result.status };
  await db.statistic.upsert({
    where: { day_status: key },
    create: key,
    update: { count: { increment: 1 } },
  });
  return result;
});
// Password-only access is opt-in for one local development account.
const localDatabase = new URL(env.DATABASE_URL);
const localAdminId =
  !prod &&
  staffOrigin === "http://admin.localhost:5173" &&
  localDatabase.hostname === "127.0.0.1" &&
  localDatabase.pathname === "/hu_dev"
    ? process.env.LOCAL_ADMIN_ID
    : undefined;
function localLogin(r: Request) {
  return Boolean(localAdminId && r.socket.remoteAddress === "127.0.0.1");
}
route("get", "/auth/options", "public", async (r) => ({
  localAdmin: localLogin(r),
}));
route("post", "/auth/login", "public", async (r, s) => {
  await limit("login:" + r.ip, 15, 300);
  const credentials = z
    .object({
      login,
      password: z.string().max(128),
      token: z
        .string()
        .regex(/^\d{6}$/)
        .optional(),
    })
    .parse(r.body);
  await limit("user:" + digest(credentials.login), 10, 300);
  const user = await db.employee.findUnique({
    where: { login: credentials.login },
  });
  const passwordOnly =
    localLogin(r) &&
    user?.id === localAdminId &&
    user?.login === "admin" &&
    user.role === "Super";
  if (
    !user?.enabled ||
    !(await argon.verify(user.hash, credentials.password)) ||
    (!passwordOnly &&
      (!credentials.token ||
        otp(user.login, user.secret).validate({
          token: credentials.token,
          window: 1,
        }) === null ||
        !(await redis.set(
          "otp:" + digest(user.id + credentials.token),
          "1",
          "EX",
          100,
          "NX",
        ))))
  ) {
    await audit(db, undefined, "Login failed", undefined, s.locals.request);
    throw new Problem("Invalid credentials", 401);
  }
  const old = r.headers.cookie?.match(/(?:^|; )hu=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (old) await redis.del("session:" + digest(old));
  const token = randomBytes(32).toString("hex");
  await audit(db, { ...user, grants: [], request: s.locals.request }, "Login");
  await redis.set(
    "session:" + digest(token),
    user.id + ":" + user.version,
    "EX",
    28800,
  );
  s.cookie("hu", token, {
    sameSite: "strict",
    secure: prod,
    httpOnly: true,
    path: "/",
    maxAge: 28800000,
  });
});
route("post", "/auth/logout", "", async (r, s, a) => {
  await redis.del(s.locals.key);
  s.clearCookie("hu");
  await audit(db, a, "Logout");
});
route("get", "/auth/me", "", async (r, s, a) => ({
  login: a.login,
  grants: a.grants,
  kinds: (await db.kind.findMany()).map((k) => k.name),
  settings: await db.settings.findFirst(),
}));
export function finish() {
  if (!prod) {
    const document = {
      openapi: "3.0.3",
      info: {
        title: "HU-Dentistry",
        version: "1.0.0",
        description:
          "Sign in through the portal. For write requests include X-HU: 1 and the configured Origin. Request fields are documented in docs/api.md.",
      },
      servers: [{ url: "/api/v1" }],
      paths,
    };
    app.get("/openapi.json", (r, s) => s.json(document));
    app.use("/docs", swagger.serve, swagger.setup(document));
  }
  app.use((r, s) => s.status(404).json({ error: "Not found" }));
  const errors: ErrorRequestHandler = async (e, r, s, next) => {
    if (s.headersSent) return next(e);
    const status =
      e instanceof Problem
        ? e.status
        : e instanceof z.ZodError ||
            e instanceof SyntaxError ||
            e instanceof multer.MulterError
          ? 400
          : e.code === "P2025"
            ? 404
            : e.code === "P2002" || e.code === "P2034"
              ? 409
              : 500;
    if (s.locals.actor && r.method !== "GET")
      await audit(
        db,
        s.locals.actor,
        "Failed " + r.method,
        undefined,
        String(r.route?.path || "") + " " + status,
      ).catch(() => log.error("Audit unavailable"));
    if (status === 500)
      log.error(
        { request: s.locals.request, kind: e.name, code: e.code },
        "Request failed",
      );
    s.status(status).json({
      error:
        e instanceof Problem
          ? e.message
          : e instanceof z.ZodError
            ? e.issues.map((i) => i.path.join(".") + " " + i.message).join(", ")
            : e instanceof multer.MulterError
              ? e.message
              : status === 409
                ? "Conflict"
                : status === 404
                  ? "Record unavailable"
                  : "Request failed",
    });
  };
  app.use(errors);
}
