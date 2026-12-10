// A tiny static server that behaves like GitHub Pages for a project site:
// files are served under a base path, and anything missing gets 404.html with
// status 404 (Pages has no rewrites). `vite preview` would instead fall back
// to index.html with status 200 and hide a missing 404.html.
//
// Usage: node e2e/pages-server.ts <dir> <base> <port>
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";

const [dir = "dist-pages", base = "/konduit-js/", port = "4174"] =
  process.argv.slice(2);
const root = resolve(dir);

const contentTypes: Record<string, string> = {
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
};

async function fileFor(urlPath: string): Promise<string | null> {
  const path = join(root, normalize(urlPath));
  if (!path.startsWith(root)) return null;
  try {
    const info = await stat(path);
    if (info.isFile()) return path;
    if (info.isDirectory()) return await fileFor(join(urlPath, "index.html"));
  } catch {}
  return null;
}

createServer(async (request, response) => {
  const { pathname } = new URL(request.url ?? "/", "http://localhost");
  const decoded = decodeURIComponent(pathname);
  const file = decoded.startsWith(base)
    ? await fileFor(decoded.slice(base.length))
    : null;
  const [status, path] = file ? [200, file] : [404, await fileFor("404.html")];
  if (!path) {
    response.writeHead(404).end("Not found");
    return;
  }
  response.writeHead(status, {
    "content-type": contentTypes[extname(path)] ?? "application/octet-stream",
  });
  response.end(await readFile(path));
}).listen(Number(port), "127.0.0.1", () => {
  console.log(`Serving ${root} at http://127.0.0.1:${port}${base}`);
});
