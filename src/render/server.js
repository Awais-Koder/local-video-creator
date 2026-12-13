/**
 * Static dev/render server. Chrome needs http:// (ES modules + import maps do
 * not work from file://). Binds to 127.0.0.1 only.
 */
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT } from "./bins.js";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".bin": "application/octet-stream",
  ".hdr": "application/octet-stream",
  ".wasm": "application/wasm",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};

export async function startStaticServer({ root = PROJECT_ROOT, host = "127.0.0.1", port = 0 } = {}) {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", `http://${host}`);
      let pathname = decodeURIComponent(url.pathname);
      if (pathname === "/") pathname = "/src/page/index.html";
      if (pathname === "/favicon.ico") {
        res.writeHead(204).end();
        return;
      }

      const safe = path.normalize(pathname).replace(/^(\.\.[/\\])+/, "");
      const full = path.join(root, safe);

      if (!full.startsWith(root)) {
        res.writeHead(403).end("forbidden");
        return;
      }

      const st = await stat(full).catch(() => null);
      if (!st || st.isDirectory()) {
        res.writeHead(404, { "content-type": "text/plain" }).end(`not found: ${pathname}`);
        return;
      }

      const data = await readFile(full);
      res.writeHead(200, {
        "content-type": MIME[path.extname(full).toLowerCase()] || "application/octet-stream",
        "content-length": data.length,
        "cache-control": "no-store",
      });
      res.end(data);
    } catch (err) {
      res.writeHead(500, { "content-type": "text/plain" }).end(String(err));
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });

  const addr = server.address();
  return {
    server,
    port: addr.port,
    url: `http://${host}:${addr.port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
