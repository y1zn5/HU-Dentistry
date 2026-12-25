import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import argon from "argon2";
process.loadEnvFile();
if (
  !process.env.DATABASE_URL?.endsWith("/hu_test") ||
  new URL(process.env.DATABASE_URL).hostname !== "127.0.0.1"
)
  throw Error("Local test only");
test("public verification and Arabic RTL", async ({ page }) => {
  const db = new PrismaClient();
  const c = await db.certificate.findFirstOrThrow({
    where: { state: "Active", expires: null },
  });
  await db.$disconnect();
  await page.goto("/");
  await expect(page.locator(".faculty-logo")).toBeVisible();
  await expect(page.locator('a[href*="admin"]')).toHaveCount(0);
  expect((await page.request.get("/admin")).status()).toBe(404);
  expect((await page.request.get("/api/v1/auth/me")).status()).toBe(404);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: ".local/home.png", fullPage: true });
  await page.getByLabel("Certificate ID").fill(c.code.toLowerCase());
  await page.getByRole("button", { name: "Verify Certificate" }).click();
  await expect(
    page.getByText("Certificate Successfully Verified"),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 840 });
  await page.getByText("العربية").click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByText("تم التحقق من الشهادة بنجاح")).toBeVisible();
  await page.screenshot({ path: ".local/rtl.png", fullPage: true });
});
test("staff registers, previews and submits PDF", async ({ page }) => {
  const { db, otp, encrypt, redis } = await import("../backend/src/core");
  const login = randomUUID(),
    password = randomUUID(),
    secret = otp(login);
  await db.employee.create({
    data: {
      login,
      role: "Officer",
      hash: await argon.hash(password),
      secret: encrypt(secret.secret.base32),
    },
  });
  page.on("pageerror", (e) => console.log(e.message));
  try {
    await page.goto("http://admin.localhost:5173/");
    await page.locator("[name=login]").fill(login, { timeout: 10000 });
    await page.locator("[name=password]").fill(password);
    await page.locator("[name=token]").fill(secret.generate());
    await page.getByText("Sign in").click();
    await page
      .getByRole("link", { name: "Add Certificate" })
      .click({ timeout: 10000 });
    const doc = await PDFDocument.create();
    doc.addPage([900, 600]).drawText("Fictional example", { x: 100, y: 420 });
    await page.locator("input[type=file]").setInputFiles({
      name: "sample.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await doc.save()),
    });
    await page.locator("[name=name]").fill("Fictional example");
    await page.locator("[name=title]").fill("Sample document");
    await page.locator("[name=type]").selectOption("Other");
    await page.locator("[name=issued]").fill("2026-01-01");
    await page.getByText("Register & position stamps").click();
    await expect(page.locator("canvas").first()).toBeVisible({
      timeout: 15000,
    });
    await page.locator(".viewer").screenshot({ path: ".local/editor.png" });
    await page.getByRole("button", { name: "Preview" }).click();
    await page.getByRole("checkbox").last().check();
    await page.getByText("Submit for activation").click();
    await expect(
      page.getByText("Pending activation", { exact: true }),
    ).toBeVisible({ timeout: 10000 });
  } finally {
    await db.employee.update({ where: { login }, data: { enabled: false } });
    await db.$disconnect();
    await redis.quit();
  }
});
