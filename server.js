// Tiny static server, no dependencies. Local only.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 3030);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(root, p);
    if (!f.startsWith(root + path.sep) || !(await stat(f)).isFile()) throw 0;
    res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(await readFile(f));
  } catch { res.writeHead(404); res.end('Not found'); }
}).on('error', e => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.log(`Port ${port} is already in use. Rimfire is probably running already: open http://localhost:${port}\nTo use another port: PORT=3031 npm start`);
}).listen(port, '127.0.0.1', () => console.log(`Rimfire is running at http://localhost:${port}`));
