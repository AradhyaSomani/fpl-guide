// Runs the whole site on your own computer, team ID lookup included: node serve.mjs, then open http://localhost:4567
import http from "node:http"; import { readFile } from "node:fs/promises"; import { createRequire } from "node:module"; import path from "node:path"; import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "site"), load = createRequire(import.meta.url), port = process.env.PORT || 4567;
const HEADERS = JSON.parse(await readFile(path.join(root, "vercel.json"))).headers[0].headers;      // the same protection as the live site
const TYPE = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".xml": "application/xml", ".txt": "text/plain", ".png": "image/png", ".woff2": "font/woff2" };
const decode = s => { try { return decodeURIComponent(s); } catch { return "/"; } };
http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://localhost"), api = u.pathname.match(/^\/api\/(team|history|matches|live|squad|rivals|field|spare)$/);
  for (const h of HEADERS) res.setHeader(h.key, h.value);
  res.status = n => { res.statusCode = n; return res; }; res.json = j => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(j)); };
  if (api) return load(path.join(root, "api", api[1] + ".js"))({ method: req.method, query: Object.fromEntries(u.searchParams) }, res);
  const f = path.join(root, path.normalize(decode(u.pathname === "/" ? "/index.html" : u.pathname)));
  if (!f.startsWith(root + path.sep) || /(^|\/)[._]|vercel\.json$/.test(path.relative(root, f))) return res.status(403).end();
  try { const b = await readFile(f); res.setHeader("Content-Type", (TYPE[path.extname(f)] || "application/octet-stream") + "; charset=utf-8"); res.end(b); } catch { res.status(404).end("Not found"); }
}).listen(port, "127.0.0.1", () => console.log(`FPL guide is running at http://localhost:${port}`));
