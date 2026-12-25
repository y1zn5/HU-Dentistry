import { test, expect } from "@playwright/test";
import QRCode from "qrcode";

const id = "HU-DENT-2026-7K9M2X8P4R6T3W5N";
test("camera reads an ID, releases the stream and stays on the local portal", async ({
  page,
}) => {
  const qr = await QRCode.toDataURL("https://example.invalid/verify/" + id, {
    width: 500,
  });
  await page.addInitScript((src) => {
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 500;
        const stream = canvas.captureStream(10);
        const timer = setInterval(() => {
          if (stream.active) canvas.getContext("2d")!.drawImage(img, 0, 0);
          else {
            clearInterval(timer);
            document.body.dataset.camera = "stopped";
          }
        }, 100);
        return stream;
      },
    });
  }, qr);
  await page.goto("/");
  await page.getByRole("button", { name: "Scan QR" }).click();
  await expect(page).toHaveURL("http://localhost:5173/verify/" + id);
  await expect(page.locator("body")).toHaveAttribute("data-camera", "stopped");
});
test("denied camera access offers image scanning and rejects unrelated URLs", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      value: async () => {
        throw new Error("Denied");
      },
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Scan QR" }).click();
  await expect(page.getByText(/Camera unavailable/)).toBeVisible();
  const upload = page.locator("dialog input[type=file]");
  await upload.setInputFiles({
    name: "invalid.png",
    mimeType: "image/png",
    buffer: await QRCode.toBuffer("https://example.invalid/login"),
  });
  await expect(page.getByText(/No certificate code/)).toBeVisible();
  await upload.setInputFiles({
    name: "valid.png",
    mimeType: "image/png",
    buffer: await QRCode.toBuffer(id),
  });
  await expect(page).toHaveURL("http://localhost:5173/verify/" + id);
});
