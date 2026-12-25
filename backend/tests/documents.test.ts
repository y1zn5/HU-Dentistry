import { describe, it, expect } from "vitest";
import { degrees, PDFDocument, rgb } from "pdf-lib";
import sharp from "sharp";
import jsQR from "jsqr";
import { createCanvas } from "@napi-rs/canvas";
import { mkdir, writeFile } from "node:fs/promises";
import { inspect, stamp } from "../src/documents";
import {
  boxes,
  initial,
  compatible,
  warning,
  type Dimensions,
} from "../../shared/rules";
const code = "HU-DENT-2026-7K9M2X8P4R6T3W5N",
  url = "https://example.invalid/verify/" + code,
  p = { ...initial, size: 0.15, qy: 0.65 };
async function verify(before: Buffer, after: Buffer, d: Dimensions) {
  const {
    data: a,
    info: { width: w, height: h },
  } = await sharp(after)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const b = await sharp(before).ensureAlpha().raw().toBuffer();
  const { qr, id } = boxes(p, d);
  const inside = (r: typeof qr, x: number, y: number) =>
    x >= r.x * w - 2 &&
    x <= (r.x + r.w) * w + 2 &&
    y >= r.y * h - 2 &&
    y <= (r.y + r.h) * h + 2;
  let changed = 0,
    outside = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (a.readUInt32LE(i) === b.readUInt32LE(i)) continue;
      if (inside(id, x, y)) changed++;
      else if (!inside(qr, x, y)) outside++;
    }
  expect(outside).toBe(0);
  expect(changed).toBeGreaterThan(100);
  expect(jsQR(new Uint8ClampedArray(a), w, h)?.data).toBe(url);
}
async function render(bytes: Buffer) {
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdf.getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: true,
  });
  const doc = await task.promise;
  const page = await doc.getPage(1),
    viewport = page.getViewport({ scale: 2 });
  const canvas = createCanvas(viewport.width, viewport.height);
  await page.render({
    canvas: canvas as unknown as HTMLCanvasElement,
    viewport,
  }).promise;
  await task.destroy();
  return canvas.toBuffer("image/png");
}
describe("two overlays only", () => {
  it("preserves image pixels and decodes the exported QR", async () => {
    const b = await sharp({
      create: { width: 1800, height: 1200, channels: 4, background: "#e8e4ef" },
    })
      .png()
      .toBuffer();
    const copy = Buffer.from(b),
      d = await inspect(b),
      out = await stamp(b, code, url, p);
    expect(b.equals(copy)).toBe(true);
    await verify(b, out, d);
  });
  for (const rotation of [0, 90, 180, 270])
    it(
      "crop & rotation " + rotation,
      async () => {
        const doc = await PDFDocument.create(),
          page = doc.addPage([940, 660]);
        page.setCropBox(20, 30, 900, 600);
        page.setRotation(degrees(rotation));
        page.drawRectangle({
          x: 25,
          y: 35,
          width: 890,
          height: 590,
          borderColor: rgb(0.35, 0.18, 0.4),
          borderWidth: 4,
        });
        page.drawText("Fictional test document", { x: 180, y: 335, size: 26 });
        const b = Buffer.from(await doc.save()),
          d = await inspect(b);
        const out = await stamp(b, code, url, p);
        const rendered = await render(out);
        if (rotation === 0) {
          await mkdir("docs/examples", { recursive: true });
          await writeFile("docs/examples/original.pdf", b);
          await writeFile("docs/examples/stamped.pdf", out);
          await writeFile("docs/examples/stamped.png", rendered);
        }
        await verify(await render(b), rendered, d);
      },
      15000,
    );
  it("rejects scripts, malformed content and multiple pages", async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    doc.addJavaScript("test", "void 0");
    await expect(inspect(Buffer.from(await doc.save()))).rejects.toThrow(
      /Unsafe/,
    );
    doc.addPage();
    await expect(inspect(Buffer.from(await doc.save()))).rejects.toThrow();
    await expect(inspect(Buffer.from("<html>"))).rejects.toThrow();
  });
  it("checks EXIF orientation and geometry", async () => {
    const data = await sharp({
      create: { width: 1800, height: 1200, channels: 3, background: "white" },
    })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const d = await inspect(data);
    expect(d.w).toBe(1200);
    expect(compatible(d, { ...d, w: 1800 })).toBe(false);
    expect(warning({ ...initial, x: 0.99 }, d)).toBeTruthy();
    expect(warning({ ...initial, x: 0.07, y: 0.7 }, d)).toBeTruthy();
  });
});
