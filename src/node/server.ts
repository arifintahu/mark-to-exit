// HTTP server for the VPS: /api/* goes to the shared handler, everything else
// is the built client (dist/client) with a single-page-app fallback.
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { handleApi } from '../server/app';
import { openStorage } from './sqlite';

// Local runs read .env; on the VPS systemd passes the variables in.
if (existsSync('.env')) process.loadEnvFile('.env');

const apiKey = process.env.CG_API_KEY;
if (!apiKey) throw new Error('CG_API_KEY is not set');
const PORT = Number(process.env.PORT ?? 8792);
const HOST = process.env.HOST ?? '127.0.0.1';
const STATIC_DIR = resolve(process.env.STATIC_DIR ?? 'dist/client');
const DB_PATH = process.env.DB_PATH ?? 'data/mark-to-exit.db';
const MAX_BODY = 16 * 1024;

mkdirSync(dirname(DB_PATH), { recursive: true });
const storage = openStorage(DB_PATH);

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
};

function serveStatic(pathname: string, res: ServerResponse) {
  // Resolve inside STATIC_DIR only; anything unknown gets index.html (client-side routes like /r/:id).
  const target = normalize(join(STATIC_DIR, decodeURIComponent(pathname)));
  const inside = target.startsWith(STATIC_DIR + sep);
  const file = inside && existsSync(target) && statSync(target).isFile() ? target : join(STATIC_DIR, 'index.html');
  const immutable = file.includes(`${sep}assets${sep}`);
  res.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-content-type-options': 'nosniff',
  });
  res.end(readFileSync(file));
}

async function readBody(req: IncomingMessage): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req as AsyncIterable<Buffer>) {
    size += c.length;
    if (size > MAX_BODY) return null;
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

function toHeaders(req: IncomingMessage): Headers {
  const h = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (v !== undefined) h.set(k, Array.isArray(v) ? v.join(', ') : v);
  }
  return h;
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    if (!url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405).end();
        return;
      }
      serveStatic(url.pathname, res);
      return;
    }
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
    const body = hasBody ? await readBody(req) : null;
    if (hasBody && body === null) {
      res.writeHead(413, { 'content-type': 'application/json' }).end('{"error":"request body too large"}');
      return;
    }
    const request = new Request(url, { method: req.method, headers: toHeaders(req), body: hasBody ? new Uint8Array(body!) : undefined });
    const r = (await handleApi(request, { apiKey, store: storage.store, takeBudget: storage.takeBudget }))!;
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    // Errors never include the API key (see CoinGeckoError); log the message only.
    console.error((e as Error).message);
    if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' });
    res.end('{"error":"internal error"}');
  }
}).listen(PORT, HOST, () => console.log(`listening on http://${HOST}:${PORT}`));
