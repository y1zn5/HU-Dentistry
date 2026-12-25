import { inflateRawSync } from "node:zlib";
// Restrict import to ordinary single-volume, bounded OOXML workbooks.
export function checkWorkbook(data: Buffer) {
  const end = data.lastIndexOf(Buffer.from("504b0506", "hex"));
  const check = (ok: boolean) => {
    if (!ok) throw Error("Invalid workbook");
  };
  check(
    end >= 0 &&
      data.readUInt16LE(end + 4) === 0 &&
      data.readUInt16LE(end + 6) === 0,
  );
  let pos = data.readUInt32LE(end + 16),
    left = 16 * 1024 * 1024;
  const count = data.readUInt16LE(end + 10),
    paths = new Set<string>();
  check(count > 0 && count <= 256);
  for (let i = 0; i < count; i++) {
    check(data.readUInt32LE(pos) === 0x02014b50);
    const method = data.readUInt16LE(pos + 10),
      size = data.readUInt32LE(pos + 20),
      raw = data.readUInt32LE(pos + 24);
    const n = data.readUInt16LE(pos + 28),
      name = data.toString("utf8", pos + 46, pos + 46 + n);
    check(
      (method === 0 || method === 8) &&
        !(data.readUInt16LE(pos + 8) & 1) &&
        raw <= left &&
        raw <= 8388608,
    );
    check(
      !paths.has(name) &&
        !name.includes("..") &&
        !/[\\:]/.test(name) &&
        !name.startsWith("/") &&
        !/vbaProject|externalLinks|embeddings/i.test(name),
    );
    paths.add(name);
    const part = data.readUInt32LE(pos + 42);
    check(
      data.readUInt32LE(part) === 0x04034b50 &&
        data.readUInt16LE(part + 8) === method,
    );
    const start =
      part + 30 + data.readUInt16LE(part + 26) + data.readUInt16LE(part + 28);
    const bytes = data.subarray(start, start + size);
    const decoded =
      method === 8
        ? inflateRawSync(bytes, { maxOutputLength: raw + 1 })
        : bytes;
    check(
      decoded.length === raw &&
        !/<!DOCTYPE|<!ENTITY/i.test(decoded.toString("utf8")),
    );
    left -= raw;
    pos += 46 + n + data.readUInt16LE(pos + 30) + data.readUInt16LE(pos + 32);
  }
  check(pos === end && paths.has("xl/workbook.xml"));
}
