import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.argv[2] || 5200);
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".glb": "model/gltf-binary",
  ".hdr": "application/octet-stream",
};

const CATALOG_FALLBACK_ROOT = path.join(ROOT, "release", "web", "catalog-github");

function isInsideDir(baseDir, candidate) {
  const rel = path.relative(baseDir, candidate);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

http
  .createServer((req, res) => {
    let p;
    try {
      p = decodeURIComponent((req.url || "/").split("?")[0]);
    } catch {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" }).end("bad request");
      return;
    }
    if (p === "/") p = "/index.html";
    let file = path.resolve(ROOT, "." + p);
    let validPath = isInsideDir(ROOT, file);
    if (validPath && !fs.existsSync(file) && p.startsWith("/catalog-github/")) {
      const subRel = p.slice("/catalog-github/".length);
      const releaseFallback = path.resolve(CATALOG_FALLBACK_ROOT, subRel);
      if (isInsideDir(CATALOG_FALLBACK_ROOT, releaseFallback) && fs.existsSync(releaseFallback)) {
        file = releaseFallback;
        validPath = true;
      }
    }
    if (!validPath || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end("not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    fs.createReadStream(file).pipe(res);
  })
  .listen(PORT, "127.0.0.1", () => console.log("serving", ROOT, "on", PORT));
