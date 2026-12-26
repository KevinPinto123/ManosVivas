/* Abre SelIA en tu computadora, con la web y el servidor juntos, sin instalar nada.
 *   node herramientas/local.mjs        http://localhost:8731
 * Si existe .env.local usa esas claves. Lo guardado queda en .datos/local.json,
 * salvo que haya una base de datos configurada. */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(RAIZ);
if (fs.existsSync('.env.local')) process.loadEnvFile('.env.local');
process.env.SENIA_LOCAL = '1';
fs.mkdirSync('.datos', { recursive: true });
process.env.SENIA_ARCHIVO ||= path.join(RAIZ, '.datos', 'local.json');
const PUERTO = Number(process.env.PUERTO) || 8731;

const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json' };

http.createServer(async (q, r) => {
  try {
    const url = new URL(q.url, 'http://localhost:' + PUERTO);
    const api = /^\/api\/([a-z]+)$/.exec(url.pathname);
    if (api && fs.existsSync(`api/${api[1]}.mjs`)) {
      const f = (await import(`../api/${api[1]}.mjs`))[q.method];
      if (!f) { r.writeHead(405).end(); return; }
      const trozos = []; for await (const t of q) trozos.push(t);
      const s = await f(new Request(url, { method: q.method, headers: q.headers, body: q.method === 'POST' ? Buffer.concat(trozos) : undefined }));
      r.writeHead(s.status, Object.fromEntries(s.headers)).end(Buffer.from(await s.arrayBuffer()));
      return;
    }
    const ruta = path.join(RAIZ, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    const tipo = TIPOS[path.extname(ruta)];
    // Solo archivos de la web: nada oculto (.env.local, .git, .datos) ni fuera de la carpeta.
    const dentro = path.relative(RAIZ, ruta);
    if (!tipo || dentro.startsWith('..') || dentro.split(path.sep).some((x) => x.startsWith('.')) || !fs.existsSync(ruta)) { r.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('No existe'); return; }
    r.writeHead(200, { 'Content-Type': tipo, 'Cache-Control': 'no-store' }); fs.createReadStream(ruta).pipe(r);
  } catch (e) { console.error(e); if (!r.headersSent) r.writeHead(500); r.end(); }
}).listen(PUERTO, 'localhost', () => console.log('SelIA en http://localhost:' + PUERTO));
