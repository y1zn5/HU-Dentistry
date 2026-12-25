import { PDFDocument, PDFDict, PDFName, PDFArray, degrees } from "pdf-lib";
import sharp from "sharp";
import QRCode from "qrcode";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import {
  boxes,
  layout,
  warning,
  type Dimensions,
  type Layout,
} from "../../shared/rules";
import { resolve } from "node:path";
for (const weight of ["Regular", "Bold"])
  GlobalFonts.registerFromPath(
    resolve(
      "node_modules/pdfjs-dist/standard_fonts/LiberationSans-" +
        weight +
        ".ttf",
    ),
    "HU" + weight,
  );
const max = 40000000;
export const qr = (url: string) =>
  QRCode.toBuffer(url, { margin: 4, errorCorrectionLevel: "Q", scale: 20 });
async function pdf(data: Buffer) {
  const doc = await PDFDocument.load(data, {
    throwOnInvalidObject: true,
    updateMetadata: false,
  });
  if (doc.getPageCount() !== 1) throw Error("One page required");
  const seen = new Set();
  function check(v: unknown) {
    if (seen.has(v)) return;
    seen.add(v);
    if (v instanceof PDFName) {
      const n = v.decodeText();
      if (["Sig", "ByteRange", "DocMDP"].includes(n))
        throw Error("Signed PDF — stamping may invalidate the signature");
      if (
        [
          "JavaScript",
          "JS",
          "AA",
          "OpenAction",
          "Launch",
          "EmbeddedFile",
          "EmbeddedFiles",
          "RichMedia",
          "GoToR",
          "SubmitForm",
          "ImportData",
          "URI",
          "XFA",
          "Sound",
          "Movie",
          "GoToE",
          "Rendition",
          "RichMediaContent",
          "Filespec",
        ].includes(n)
      )
        throw Error("Unsafe PDF");
    } else if (v instanceof PDFDict)
      for (const [k, val] of v.entries()) {
        check(k);
        check(val);
      }
    else if (v instanceof PDFArray) v.asArray().forEach(check);
    else if (v && typeof v === "object" && "dict" in v) check(v.dict);
  }
  for (const [, obj] of doc.context.enumerateIndirectObjects()) check(obj);
  if (
    doc.catalog.has(PDFName.of("AcroForm")) ||
    doc.getPage(0).node.Annots()?.size()
  )
    throw Error("Forms and annotations unsupported");
  return doc;
}
export async function inspect(data: Buffer): Promise<Dimensions> {
  const base = { pages: 1, page: 0 } as const;
  if (data.subarray(0, 5).toString() === "%PDF-") {
    const page = (await pdf(data)).getPage(0),
      c = page.getCropBox(),
      m = page.getMediaBox(),
      rotation = ((page.getRotation().angle % 360) + 360) % 360;
    if (
      rotation % 90 ||
      page.node.has(PDFName.of("UserUnit")) ||
      c.x < m.x ||
      c.y < m.y ||
      c.width + c.x > m.width + m.x ||
      c.height + c.y > m.height + m.y ||
      Math.min(c.width, c.height) < 80 ||
      Math.max(c.width, c.height) > 4000
    )
      throw Error("Unsupported page box");
    return {
      ...base,
      format: "pdf",
      rotation,
      w: rotation % 180 ? c.height : c.width,
      h: rotation % 180 ? c.width : c.height,
    };
  }
  if (
    !data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) &&
    data.readUInt16BE() !== 0xffd8
  )
    throw Error("Unsupported file");
  const img = sharp(data, { limitInputPixels: max, failOn: "warning" }),
    m = await img.metadata();
  if (
    !["png", "jpeg"].includes(m.format) ||
    (m.pages ?? 1) > 1 ||
    Math.max(m.width, m.height) > 16000 ||
    m.space !== "srgb" ||
    m.depth !== "uchar"
  )
    throw Error("Unsupported image");
  await img.stats();
  return {
    ...base,
    format: m.format as "jpeg" | "png",
    rotation: 0,
    w: m.autoOrient.width,
    h: m.autoOrient.height,
  };
}
export function label(code: string, p: Layout) {
  const canvas = createCanvas(1408, 96),
    ctx = canvas.getContext("2d");
  if (p.white) {
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 1408, 96);
  }
  ctx.font = "64px HU" + (p.family === "Sans" ? "Regular" : "Bold");
  ctx.textAlign = p.align;
  ctx.fillStyle = p.color;
  ctx.fillText(
    code,
    p.align === "left" ? 4 : p.align === "center" ? 704 : 1404,
    70,
    1400,
  );
  return canvas.toBuffer("image/png");
}
export async function stamp(
  data: Buffer,
  code: string,
  url: string,
  settings: Layout,
) {
  const d = await inspect(data),
    p = layout.parse(settings),
    error = warning(p, d);
  if (error) throw Error(error);
  const b = boxes(p, d),
    items = [
      { ...b.qr, input: await qr(url) },
      { ...b.id, input: label(code, p) },
    ];
  if (d.format === "pdf") {
    const doc = await pdf(data),
      page = doc.getPage(0),
      crop = page.getCropBox();
    for (const i of items) {
      const u = i.x * d.w,
        v = (i.y + i.h) * d.h;
      const [x, y] =
        d.rotation === 90
          ? [v, u]
          : d.rotation === 180
            ? [crop.width - u, v]
            : d.rotation === 270
              ? [crop.width - v, crop.height - u]
              : [u, crop.height - v];
      page.drawImage(await doc.embedPng(i.input), {
        x: crop.x + x,
        y: crop.y + y,
        width: i.w * d.w,
        height: i.h * d.h,
        rotate: degrees(d.rotation),
      });
    }
    return Buffer.from(await doc.save());
  }
  const overlays = await Promise.all(
    items.map(async (i, index) => ({
      left: Math.floor(i.x * d.w),
      top: Math.floor(i.y * d.h),
      input: await sharp(i.input)
        .resize(Math.floor(i.w * d.w), Math.floor(i.h * d.h), {
          fit: "fill",
          kernel: index ? "lanczos3" : "nearest",
        })
        .png()
        .toBuffer(),
    })),
  );
  return sharp(data, { limitInputPixels: max })
    .autoOrient()
    .composite(overlays)
    .png()
    .toBuffer();
}
