import type { Response } from "express";
import Excel from "exceljs";
import { fields, metadata } from "../../shared/rules";
import { ensure, Problem } from "./core";
export const headers = ["filename", ...Object.keys(fields)];
export function manifest(rows: string[][], common: Record<string, string>) {
  const columns = rows.shift();
  ensure(
    columns &&
      columns.includes("filename") &&
      new Set(columns).size === columns.length &&
      columns.every((k) => headers.includes(k)) &&
      rows.length > 0 &&
      rows.length <= 2000,
    "Check headers and row count",
  );
  const names = new Set(),
    refs = new Set(),
    records = new Set();
  return rows.map((row, i) => {
    const { filename, ...m } = Object.fromEntries(
      columns.map((k, j) => [k, row[j]?.trim()]).filter((pair) => pair[1]),
    );
    const prefix = "Row " + (i + 2) + ": ";
    ensure(
      filename &&
        filename.length <= 180 &&
        !/[\\/]/.test(filename) &&
        !names.has(filename.toLowerCase()),
      prefix + "missing or duplicate filename",
    );
    names.add(filename.toLowerCase());
    const result = metadata.safeParse({ ...common, ...m });
    if (!result.success)
      throw new Problem(
        prefix +
          result.error.issues
            .map((x) => x.path.join(".") + " " + x.message)
            .join(", "),
      );
    const key = JSON.stringify(result.data);
    ensure(
      !records.has(key) && (!m.reference || !refs.has(m.reference)),
      prefix + "duplicate metadata",
    );
    records.add(key);
    refs.add(m.reference);
    return { filename, metadata: result.data };
  });
}
export async function spreadsheet(
  s: Response,
  format: string,
  rows: string[][],
) {
  const book = new Excel.Workbook(),
    sheet = book.addWorksheet("Certificates");
  sheet.addRows(
    rows.map((row) => row.map((v) => (/^[\s]*[=+@-]/.test(v) ? "'" + v : v))),
  );
  s.attachment("certificates." + format);
  s.send(
    Buffer.from(
      format === "csv"
        ? await book.csv.writeBuffer()
        : await book.xlsx.writeBuffer(),
    ),
  );
}
