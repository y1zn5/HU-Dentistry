import { checkWorkbook } from "./archive";
import { inspect, stamp } from "./documents";
import { parse } from "csv-parse/sync";
import Excel from "exceljs";
import type { Layout } from "../../shared/rules";
async function rows(data: Buffer) {
  if (data.toString("ascii", 0, 2) !== "PK")
    return parse(data, {
      bom: true,
      skip_empty_lines: true,
      max_record_size: 10000,
    });
  checkWorkbook(data);
  const book = new Excel.Workbook();
  await book.xlsx.load(data as unknown as Parameters<typeof book.xlsx.load>[0]);
  const output: string[][] = [];
  book.worksheets[0].eachRow((row) => {
    if (
      book.worksheets[0].columnCount > 32 ||
      row.cellCount > 32 ||
      output.length > 2000
    )
      throw Error();
    output.push(
      Array.from({ length: book.worksheets[0].columnCount }, (_, i) => {
        const v = row.getCell(i + 1).value;
        if (v instanceof Date) return v.toISOString().slice(0, 10);
        if (v !== null && typeof v === "object") throw Error();
        return String(v ?? "");
      }),
    );
  });
  return output;
}
process.once(
  "message",
  async ({
    data,
    task,
    code,
    url,
    p,
  }: {
    data: Buffer;
    task: string;
    code: string;
    url: string;
    p: Layout;
  }) => {
    try {
      const value =
        task === "sheet"
          ? await rows(data)
          : task === "stamp"
            ? await stamp(data, code, url, p)
            : await inspect(data);
      process.send!({ value });
    } catch (e) {
      process.send!({
        error:
          e instanceof Error &&
          /^(Signed PDF|One page|Unsafe PDF|Unsupported page|Forms and)/.test(
            e.message,
          )
            ? e.message
            : "Invalid, encrypted or unsupported document",
      });
    }
  },
);
