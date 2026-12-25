import { connect } from "node:net";
import { Problem } from "./core";
// clamd's INSTREAM transport. The endpoint is set only by the operator.
export function scan(data: Buffer) {
  const host = process.env.CLAMD_HOST;
  if (!host) return;
  return new Promise<void>((resolve, reject) => {
    const socket = connect({ host, port: 3310 });
    const fail = () => {
      socket.destroy();
      reject(new Problem("Scanner unavailable", 503));
    };
    socket.setTimeout(15000, fail);
    socket.once("error", fail);
    socket.once("connect", () => {
      socket.write("zINSTREAM\0");
      for (let i = 0; i < data.length; i += 65536) {
        const part = data.subarray(i, i + 65536),
          size = Buffer.alloc(4);
        size.writeUInt32BE(part.length);
        socket.write(size);
        socket.write(part);
      }
      socket.write(Buffer.alloc(4));
    });
    let reply = "";
    socket.on("data", (chunk) => {
      reply += chunk.toString();
      if (reply.length > 2048) return fail();
      if (reply.includes("\0")) {
        if (reply === "stream: OK\0") resolve();
        else reject(new Problem("Scanner rejected file"));
        socket.destroy();
      }
    });
    socket.once("close", () => reject(new Problem("Scanner unavailable", 503)));
  });
}
