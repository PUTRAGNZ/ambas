// Estore v3 — server Node.js (Render / Railway / VPS).
// Adapter tipis: seluruh logika API ada di worker.js, sehingga perilaku Node & Cloudflare identik.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Readable} from 'node:stream';
import nodemailer from 'nodemailer';
import worker from './worker.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PUB = path.join(DIR, 'public');

// .env sederhana (tanpa dependensi). Variabel yang sudah ada di environment tidak ditimpa.
try {
  for (const line of fs.readFileSync(path.join(DIR, '.env'), 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][\w]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch { /* .env opsional */ }

process.on('unhandledRejection', e => console.error('[unhandledRejection]', e));
process.on('uncaughtException', e => console.error('[uncaughtException]', e));

const E = process.env;
if (!E.SUPABASE_URL || !E.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('FATAL: SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diisi (Environment Variables).');
  process.exit(1);
}

const smtp = E.SMTP_HOST
  ? nodemailer.createTransport({host: E.SMTP_HOST, port: +E.SMTP_PORT || 587, secure: +E.SMTP_PORT === 465, auth: {user: E.SMTP_USER, pass: E.SMTP_PASS}})
  : null;

const MIME = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2'};

// Emulasi binding ASSETS milik Cloudflare
const ASSETS = {
  async fetch(req) {
    let p = decodeURIComponent(new URL(req.url).pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.normalize(path.join(PUB, p));
    if (!file.startsWith(PUB + path.sep) || path.basename(file).startsWith('.')) return new Response('Not Found', {status: 404});
    try {
      const buf = await fs.promises.readFile(file);
      return new Response(buf, {headers: {'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': file.endsWith('index.html') ? 'no-cache' : 'public, max-age=300'}});
    } catch { return new Response('Not Found', {status: 404}); }
  }
};

const env = {...E, ASSETS};
if (smtp) env.SMTP_SEND = async m => {
  try { await smtp.sendMail(m); }
  catch (e) { console.error('SMTP', e); throw Object.assign(new Error('Email gagal dikirim, periksa konfigurasi SMTP'), {status: 502, expose: true}); }
};
const ctx = {waitUntil: p => Promise.resolve(p).catch(e => console.error(e)), passThroughOnException() {}};

const server = http.createServer(async (nreq, nres) => {
  try {
    if (nreq.url === '/healthz') { nres.writeHead(200, {'Content-Type': 'application/json'}); return nres.end('{"ok":true}'); }
    const headers = new Headers();
    for (const [k, v] of Object.entries(nreq.headers)) if (v != null) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
    const fwd = String(nreq.headers['x-forwarded-for'] || '').split(',')[0].trim();
    headers.set('cf-connecting-ip', fwd || nreq.socket.remoteAddress || 'unknown');
    const proto = nreq.headers['x-forwarded-proto'] || 'http';
    const init = {method: nreq.method, headers};
    if (!['GET', 'HEAD'].includes(nreq.method)) { init.body = Readable.toWeb(nreq); init.duplex = 'half'; }
    const res = await worker.fetch(new Request(`${proto}://${nreq.headers.host || 'localhost'}${nreq.url}`, init), env, ctx);
    const out = {};
    res.headers.forEach((v, k) => { out[k] = v; });
    nres.writeHead(res.status, out);
    nres.end(nreq.method === 'HEAD' ? undefined : Buffer.from(await res.arrayBuffer()));
  } catch (e) {
    console.error(e);
    if (!nres.headersSent) nres.writeHead(500, {'Content-Type': 'application/json'});
    nres.end('{"error":"Terjadi kesalahan server"}');
  }
});

setInterval(() => worker.scheduled({}, env, ctx), 6e4).unref();
const PORT = +E.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => console.log('Estore v3 berjalan di :' + PORT));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
