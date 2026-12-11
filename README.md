# Estore v3.1 — Ultimate Glassmorphism

Backend: Supabase + Resend + Cloudflare Workers (`worker.js`) atau Node.js (`server.js`). Frontend statis di `public/` (Netlify / Workers Assets / Node).

## Struktur
- `public/index.html` — kerangka semantik
- `public/css/glass.css` — seluruh gaya (tema, responsif, mode lite)
- `public/js/motion.js` — GSAP + ScrollTrigger, partikel mikro, guard FPS
- `public/js/api.js` — klien API (semua `fetch` ke `/api/...` relatif)
- `public/js/ui.js` — helper, ikon, modal, drawer, toast
- `public/js/app.js` — katalog, produk, keranjang, checkout, pesanan, bantuan
- `public/js/auth.js` — auth multi-metode + akun/sesi perangkat
- `public/js/admin.js` — dashboard admin (7 tab)
- `worker.js` / `server.js` / `schema.sql` / `wrangler.toml` / `netlify.toml`

## Env (Worker: Secrets; Node: environment variable)
Wajib: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `MAIL_FROM`.
Disarankan: `ADMIN_EMAILS`, `SITE_URL` (domain frontend, untuk Magic Link), `TRIPAY_*`.

## Deploy
1. Supabase → SQL Editor → jalankan `schema.sql`.
2. Backend (pilih satu): Cloudflare Workers (`npx wrangler deploy`) atau Node (`npm start`).
3. Netlify: Publish directory `public`, tanpa build command. Edit `netlify.toml` → ganti `GANTI-DENGAN-BACKEND-ANDA` dengan host backend.
4. Set `SITE_URL` di backend = URL Netlify Anda.
5. Cek `/api/health` lalu login admin (password → kode OTP perangkat).
