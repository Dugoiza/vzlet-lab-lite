"use strict";

const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { outputDirectory } = require("./source-profile.cjs");

const root = outputDirectory(path.resolve(__dirname, ".."), process.argv.includes("--local-engines"));
const portFlag = process.argv.find(value => value.startsWith("--port="));
const port = portFlag ? Number(portFlag.slice("--port=".length)) : 4173;
if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error("Неверный порт.");
if (!fs.existsSync(path.join(root, "index.html"))) throw Error("Сначала соберите исходную сборку.");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".wasm": "application/wasm", ".md": "text/plain; charset=utf-8",
  ".txt": "text/plain; charset=utf-8" };

const server = http.createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname); }
  catch { res.writeHead(400).end(); return; }
  const relative = pathname === "/" ? "index.html" : pathname.slice(1);
  if (!["GET", "HEAD"].includes(req.method) || relative.split("/").some(part =>
      !part || part.startsWith(".") || /[:\\\0]/.test(part))) {
    res.writeHead(404).end();
    return;
  }
  const file = path.join(root, relative);
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  const type = types[path.extname(file)];
  if (!stat?.isFile() || !type) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "Content-Type": type, "Content-Length": stat.size, "X-Content-Type-Options": "nosniff" });
  if (req.method === "HEAD") res.end();
  else fs.createReadStream(file).pipe(res);
});
server.listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + server.address().port));
