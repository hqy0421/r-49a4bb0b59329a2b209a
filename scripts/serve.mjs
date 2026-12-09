import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve, extname, sep} from "node:path";
import {fileURLToPath} from "node:url";

const output = fileURLToPath(new URL("../dist/", import.meta.url));
const types = {".html": "text/html", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json"};
export async function startServer(port = 4176) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname === "/favicon.ico") {
      res.writeHead(204).end();
      return;
    }
    let filename = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    filename = resolve(output, filename);
    const type = types[extname(filename)];
    if (!filename.startsWith(resolve(output) + sep) || !type) {
      res.writeHead(404).end("Not found");
      return;
    }
    try {
      const bytes = await readFile(filename);
      res.writeHead(200, {"Content-Type": type + "; charset=utf-8", "Content-Length": bytes.length,
        "Cache-Control": "no-cache"});
      res.end(bytes);
    } catch {
      res.writeHead(404).end("Not found");
    }
  });
  await new Promise((done, fail) => {
    server.once("error", fail);
    server.listen(port, "127.0.0.1", done);
  });
  return {server, url: "http://127.0.0.1:" + server.address().port};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {url} = await startServer(Number(process.env.PORT ?? 4176));
  console.log("MarkupContract:", url);
}
