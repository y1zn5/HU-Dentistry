import { scan } from "./scan";
import { fork } from "node:child_process";
import { Problem, ensure } from "./core";
import type { Layout, Dimensions } from "../../shared/rules";
type Result<T> = T extends "inspect"
  ? Dimensions
  : T extends "stamp"
    ? Buffer
    : string[][];
let running = 0;
export async function processFile<T extends "inspect" | "stamp" | "sheet">(
  task: T,
  data: Buffer,
  code?: string,
  url?: string,
  p?: Layout,
) {
  ensure(running < 3, "Processing capacity reached. Retry shortly.", 503);
  running++;
  try {
    if (task !== "stamp") await scan(data);
    return await new Promise<Result<T>>((resolve, reject) => {
      const child = fork("backend/src/parser.ts", [], {
        execArgv: ["--import", "tsx", "--max-old-space-size=256"],
        serialization: "advanced",
        env: {
          PATH: process.env.PATH,
          SystemRoot: process.env.SystemRoot,
          TEMP: process.env.TEMP,
        },
        stdio: ["ignore", "ignore", "ignore", "ipc"],
      });
      const timer = setTimeout(() => child.kill(), 30000);
      child.on("exit", () => {
        clearTimeout(timer);
        reject(new Problem("File rejected or processing timed out"));
      });
      child.on("error", reject);
      child.once("message", (msg) => {
        const { value, error } = msg as { value: Result<T>; error?: string };
        child.kill();
        if (error) reject(new Problem(error));
        else resolve(value);
      });
      child.send({ task, data, code, url, p });
    });
  } finally {
    running--;
  }
}
