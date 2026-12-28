// Stand-in for the game file storage (R2) on its own address, port 3058.
// Serves the folder given as argument with the headers and cross-site rules that
// the real one needs. PUT stores a file, so an upload check can read it back.
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? "fake-r2");
const types = { js: "application/javascript", wasm: "application/wasm", data: "application/octet-stream" };

createServer(async (request, response) => {
  const name = decodeURIComponent(new URL(request.url, "http://x").pathname);
  const file = path.join(root, name);
  response.setHeader("Access-Control-Allow-Origin", "*");
  if (!file.startsWith(root + path.sep)) return response.writeHead(400).end();
  if (request.method === "PUT") {
    const parts = [];
    for await (const part of request) parts.push(part);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, Buffer.concat(parts));
    return response.end();
  }
  const body = await readFile(file).catch(() => null);
  if (!body) return response.writeHead(404).end();
  const isBrotli = name.endsWith(".br");
  const extension = path.extname(isBrotli ? name.slice(0, -3) : name).slice(1);
  response.setHeader("Content-Type", types[extension] ?? "application/octet-stream");
  response.setHeader("Content-Length", body.length);
  if (isBrotli) response.setHeader("Content-Encoding", "br");
  response.end(request.method === "HEAD" ? undefined : body);
}).listen(3058, () => console.log("fake R2 on 3058:", root));
