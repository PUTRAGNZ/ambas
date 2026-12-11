// Estore v3 — Cloudflare Workers (Web Standard APIs). Juga dipakai server.js (Node) sebagai satu-satunya sumber logika.
import {createClient} from '@supabase/supabase-js';

const BUCKET = 'digital-products';
const IMG_BUCKET = 'product-images';
const MAX_UPLOAD = 25 * 1024 * 1024;
const MAX_IMG = 5 * 1024 * 1024;
const EXTS = ['jar', 'zip', 'mcpack', 'mcaddon', 'mcworld', 'rar', '7z', 'pdf', 'txt', 'gz', 'tar', 'json', 'yml', 'yaml', 'sk'];
const IMG_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'];
const SEC = {'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin'};
const CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type'};

// ---------- util ----------
const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha256 = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const hmac = async (key, msg) => {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
};
const randHex = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const randInt = max => {
  const lim = 2 ** 32 - (2 ** 32 % max);
  let x;
  do { x = crypto.getRandomValues(new Uint32Array(1))[0]; } while (x >= lim);
  return x % max;
};
const safeEq = (a, b) => {
  a = String(a); b = String(b);
  let d = a.length ^ b.length;
  for (let i = 0, n = Math.max(a.length, b.length); i < n; i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
};
const bad = (status, message) => Object.assign(new Error(message), {status, expose: true});
const json = (o, status = 200, extra = {}) =>
  new Response(JSON.stringify(o), {status, headers: {...SEC, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra}});
const must = (res, what) => {
  if (res.error) { console.error(what, res.error); throw bad(500, 'Gagal ' + what + (/column|relation|does not exist|schema cache/i.test(res.error.message || '') ? ' — jalankan ulang schema.sql di Supabase' : '')); }
  return res.data;
};
const bg = (r, p) => { const w = Promise.resolve(p).catch(e => console.error(e)); if (r.ctx) r.ctx.waitUntil(w); return w; };
const rp = n => 'Rp' + Number(n).toLocaleString('id-ID');
const urlOk = v => /^https?:\/\/\S+$/i.test(v || '');

const clients = new WeakMap();
function sbOf(env) {
  let c = clients.get(env);
  if (!c) {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw bad(500, 'SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diisi');
    c = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {auth: {persistSession: false, autoRefreshToken: false}});
    clients.set(env, c);
  }
  return c;
}

const rl = new Map();
function limit(k, n, ms) {
  const t = Date.now();
  if (rl.size > 5000) for (const [key, v] of rl) if (!v.some(x => t - x < ms)) rl.delete(key);
  const a = (rl.get(k) || []).filter(x => t - x < ms);
  if (a.length >= n) throw bad(429, 'Terlalu banyak percobaan, coba lagi nanti');
  a.push(t); rl.set(k, a);
}

// ---------- router ----------
const routes = [];
const get = (p, f) => routes.push(['GET', p, f]);
const post = (p, f) => routes.push(['POST', p, f]);
function match(p, u) {
  const a = p.split('/'), b = u.split('/');
  if (a.length !== b.length) return null;
  const o = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i][0] === ':') { try { o[a[i].slice(1)] = decodeURIComponent(b[i]); } catch { return null; } }
    else if (a[i] !== b[i]) return null;
  }
  return o;
}

// ---------- auth ----------
// Peran SELALU dibaca dari profiles.role (database). ADMIN_EMAILS hanya auto-promoter: tidak pernah menolak admin.
async function user(r) {
  const m = /^Bearer\s+(.+)$/i.exec(r.headers.authorization || '');
  if (!m) throw bad(401, 'Perlu login');
  const {data, error} = await r.sb.auth.getUser(m[1]);
  if (error || !data.user) throw bad(401, 'Sesi berakhir, silakan login ulang');
  const id = data.user.id, email = (data.user.email || '').toLowerCase();
  const {data: p} = await r.sb.from('profiles').select('role').eq('id', id).maybeSingle();
  let role = p?.role || 'buyer';
  const listed = r.admins.includes(email);
  if (!p) {
    role = listed ? 'admin' : 'buyer';
    const ins = await r.sb.from('profiles').upsert({id, email, role}, {onConflict: 'id'});
    if (ins.error) console.error('profil', ins.error);
  } else if (listed && role !== 'admin') {
    role = 'admin';
    const up = await r.sb.from('profiles').update({role: 'admin', email}).eq('id', id);
    if (up.error) console.error('promote', up.error);
  }
  return {id, email, role};
}
async function deviceOk(r, u) {
  const d = String(r.headers['x-device-id'] || '');
  if (d.length < 16) return false;
  const {data} = await r.sb.from('verified_devices').select('device_id').eq('user_id', u.id).eq('device_id', d).maybeSingle();
  return !!data;
}
async function admin(r, needDevice = true) {
  const u = await user(r);
  if (u.role !== 'admin') throw bad(403, 'Bukan admin: set profiles.role = \'admin\' untuk email ini di Supabase');
  if (needDevice && !(await deviceOk(r, u))) throw bad(403, 'Perangkat belum diverifikasi OTP');
  return u;
}
async function settings(r) {
  const {data, error} = await r.sb.from('store_settings').select('*').eq('id', 1).maybeSingle();
  if (error || !data) throw bad(500, 'store_settings kosong: jalankan schema.sql di Supabase');
  return data;
}

// ---------- email (Resend / Brevo REST, SMTP lewat hook Node) ----------
const SANDBOX_FROM = 'Estore <onboarding@resend.dev>';
async function sendMail(r, {to, subject, text}) {
  const E = r.env, from = (E.MAIL_FROM || '').trim();
  if (E.RESEND_API_KEY) {
    const post1 = f => fetch('https://api.resend.com/emails', {method: 'POST', headers: {Authorization: 'Bearer ' + E.RESEND_API_KEY, 'Content-Type': 'application/json'}, body: JSON.stringify({from: f, to: [to], subject, text})});
    let res = await post1(from || SANDBOX_FROM), txt = '';
    if (!res.ok) {
      txt = await res.text().catch(() => '');
      if (from && !/resend\.dev/i.test(from) && /domain|verif|from/i.test(txt)) { // domain belum terverifikasi -> sandbox
        res = await post1(SANDBOX_FROM);
        txt = res.ok ? '' : await res.text().catch(() => '');
      }
    }
    if (!res.ok) {
      console.error('Resend gagal', res.status, txt);
      throw bad(502, /only send testing emails|own email/i.test(txt) ? 'Resend sandbox hanya bisa mengirim ke email pemilik akun Resend. Verifikasi domain di resend.com/domains.' : 'Email gagal dikirim, periksa RESEND_API_KEY & MAIL_FROM');
    }
    return;
  }
  if (E.BREVO_API_KEY) {
    if (!from) throw bad(500, 'MAIL_FROM belum diisi');
    const m = /^(.*)<(.+)>$/.exec(from);
    const sender = m ? {name: m[1].trim().replace(/^"|"$/g, '') || undefined, email: m[2].trim()} : {email: from};
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {method: 'POST', headers: {'api-key': E.BREVO_API_KEY, 'Content-Type': 'application/json', accept: 'application/json'}, body: JSON.stringify({sender, to: [{email: to}], subject, textContent: text})});
    if (!res.ok) { console.error('Brevo gagal', res.status, await res.text().catch(() => '')); throw bad(502, 'Email gagal dikirim, periksa BREVO_API_KEY & MAIL_FROM'); }
    return;
  }
  if (typeof E.SMTP_SEND === 'function') { await E.SMTP_SEND({from, to, subject, text}); return; }
  if (E.DEV_LOG_OTP === '1') { console.log('[DEV MAIL]', to, subject, text); return; }
  throw bad(503, 'Email belum dikonfigurasi (isi RESEND_API_KEY atau BREVO_API_KEY)');
}
function postDiscord(r, url, payload) {
  if (!url || !/^https:\/\/(?:[a-z]+\.)?(?:discord|discordapp)\.com\/api\/webhooks\//i.test(url)) return;
  bg(r, fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload)}));
}

// ---------- OTP ----------
async function sendOtp(r, email, purpose) {
  limit('otp:' + email, 5, 36e5);
  const code = String(randInt(1e6)).padStart(6, '0');
  const up = await r.sb.from('otp_codes').upsert(
    {email, purpose, code_hash: await sha256(code + email), expires_at: new Date(Date.now() + 3e5).toISOString(), tries: 0}, {onConflict: 'email,purpose'});
  if (up.error) { console.error('otp', up.error); throw bad(500, 'Gagal menyimpan OTP — jalankan ulang schema.sql (constraint UNIQUE email,purpose)'); }
  await sendMail(r, {to: email, subject: 'Kode verifikasi: ' + code, text: `Kode verifikasi Anda ${code}. Berlaku 5 menit. Jangan bagikan kode ini.`});
}
async function checkOtp(r, email, purpose, code) {
  limit('chk:' + email, 10, 6e5);
  const {data: o} = await r.sb.from('otp_codes').select('*').eq('email', email).eq('purpose', purpose).maybeSingle();
  if (!o || new Date(o.expires_at) < new Date() || o.tries >= 5) throw bad(400, 'Kode tidak valid atau kedaluwarsa, kirim ulang kode');
  if (!safeEq(o.code_hash, await sha256(String(code || '').trim() + email))) {
    await r.sb.from('otp_codes').update({tries: o.tries + 1}).eq('id', o.id);
    throw bad(400, 'Kode salah');
  }
  await r.sb.from('otp_codes').delete().eq('id', o.id);
}
const cleanEmail = v => {
  const e = String(v || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw bad(400, 'Email tidak valid');
  return e;
};

// ===== Config, sesi, publik =====
get('/api/config', r => {
  const {SUPABASE_URL: url, SUPABASE_ANON_KEY: anon} = r.env;
  if (!url || !anon || /XXXX/i.test(url)) throw bad(500, 'SUPABASE_URL / SUPABASE_ANON_KEY belum diisi (Cloudflare > Settings > Variables)');
  return {url, anon};
});
get('/api/me', async r => {
  const u = await user(r);
  return {id: u.id, email: u.email, role: u.role, adminOk: u.role === 'admin' && await deviceOk(r, u)};
});
const PUB_P = 'id,name,category,badge,price,strike_price,stock,version,compat,changelog,description,image_url,gallery,delivery_type,has_license,auto_update,created_at';
get('/api/catalog', async r => {
  const P = must(await r.sb.from('products').select(PUB_P).order('created_at', {ascending: false}), 'memuat katalog') || [];
  const R = (await r.sb.from('reviews').select('product_id,rating').limit(5000)).data || [], agg = {};
  for (const x of R) { const a = agg[x.product_id] ||= {s: 0, n: 0}; a.s += x.rating; a.n++; }
  return json(P.map(p => agg[p.id] ? {...p, rating: Math.round(agg[p.id].s / agg[p.id].n * 10) / 10, rcount: agg[p.id].n} : p), 200, {'Cache-Control': 'public, max-age=10'});
});
get('/api/store', async r => {
  const s = await settings(r);
  const {webhook_secret_key, discord_webhook_sales, discord_webhook_releases, require_admin_approval, updated_at, id, ...pub} = s;
  return json(pub, 200, {'Cache-Control': 'public, max-age=10'});
});
get('/api/reviews/:pid', async r => must(await r.sb.from('reviews').select('rating,comment,email,created_at').eq('product_id', r.params.pid).order('created_at', {ascending: false}).limit(50), 'memuat ulasan') || []);
post('/api/reviews', async r => {
  const u = await user(r), b = r.body, rating = Math.trunc(Number(b.rating));
  if (!(rating >= 1 && rating <= 5)) throw bad(400, 'Rating 1-5');
  const {data: o} = await r.sb.from('orders').select('items,status,user_id').eq('id', String(b.order_id || '')).maybeSingle();
  if (!o || o.user_id !== u.id || o.status !== 'PAID' || !o.items.some(i => i.id === b.product_id)) throw bad(403, 'Ulasan hanya untuk pembeli terverifikasi');
  const res = await r.sb.from('reviews').insert({product_id: b.product_id, order_id: b.order_id, user_id: u.id, rating, comment: String(b.comment || '').slice(0, 500)});
  if (res.error) throw bad(res.error.code === '23505' ? 409 : 500, res.error.code === '23505' ? 'Anda sudah mengulas produk ini' : 'Gagal menyimpan ulasan');
  return {ok: true};
});

// ===== Auth =====
post('/api/admin/otp/send', async r => { const u = await admin(r, false); await sendOtp(r, u.email, 'admin'); return {ok: true}; });
post('/api/admin/otp/verify', async r => {
  const u = await admin(r, false), d = String(r.body.device || '');
  if (d.length < 16) throw bad(400, 'Device ID tidak valid');
  await checkOtp(r, u.email, 'admin', r.body.code);
  must(await r.sb.from('verified_devices').upsert({user_id: u.id, device_id: d}), 'menyimpan perangkat');
  return {ok: true};
});
get('/api/admin/me', async r => { const u = await admin(r); return {email: u.email, role: 'admin'}; });
// Pembeli TIDAK boleh memakai jalur OTP/magic/daftar untuk email admin (admin = password + OTP perangkat).
async function buyerOnly(r, e) {
  const msg = 'Email ini akun admin: masuk dengan email + password';
  if (r.admins.includes(e)) throw bad(400, msg);
  const {data: pr} = await r.sb.from('profiles').select('role').eq('email', e).maybeSingle();
  if (pr?.role === 'admin') throw bad(400, msg);
}
// Pastikan akun auth ada, kembalikan id-nya.
async function ensureUser(r, e) {
  const {data: pr} = await r.sb.from('profiles').select('id').eq('email', e).maybeSingle();
  if (pr) return pr.id;
  const c = await r.sb.auth.admin.createUser({email: e, email_confirm: true});
  if (!c.error) return c.data.user.id;
  if (!/already|registered|exists/i.test(c.error.message)) { console.error(c.error); throw bad(500, 'Gagal membuat akun'); }
  const g = await r.sb.auth.admin.generateLink({type: 'magiclink', email: e});
  if (g.error || !g.data?.user?.id) { console.error(g.error); throw bad(500, 'Gagal membuat akun'); }
  return g.data.user.id;
}
// Token sekali pakai yang ditukar klien menjadi sesi permanen (verifyOtp).
async function mintSession(r, e) {
  await ensureUser(r, e);
  const g = await r.sb.auth.admin.generateLink({type: 'magiclink', email: e});
  const t = g.data?.properties;
  if (g.error || !t?.hashed_token) { console.error(g.error); throw bad(500, 'Gagal membuat sesi'); }
  return {token_hash: t.hashed_token, type: t.verification_type || 'magiclink'};
}
// Origin tujuan tautan magic: hanya dari SITE_URL (daftar, dipisah koma) atau origin worker sendiri — mencegah pencurian token via open-redirect.
function siteOrigin(r) {
  const allow = [...String(r.env.SITE_URL || '').split(',').map(x => x.trim().replace(/\/+$/, '')).filter(Boolean), r.url.origin];
  const want = String(r.body.origin || '').trim().replace(/\/+$/, '');
  return allow.includes(want) ? want : allow[0];
}
const pwOk = pw => typeof pw === 'string' && pw.length >= 8 && pw.length <= 72 && /[A-Za-z]/.test(pw) && /\d/.test(pw);

post('/api/buyer/otp/send', async r => { const e = cleanEmail(r.body.email); await buyerOnly(r, e); await sendOtp(r, e, 'buyer'); return {ok: true}; });
post('/api/buyer/otp/verify', async r => {
  const e = cleanEmail(r.body.email); await buyerOnly(r, e);
  await checkOtp(r, e, 'buyer', r.body.code);
  return await mintSession(r, e);
});
// Daftar / atur ulang password: verifikasi kepemilikan email dengan OTP (Resend), lalu password diset lewat service role.
post('/api/buyer/password/send', async r => { const e = cleanEmail(r.body.email); await buyerOnly(r, e); await sendOtp(r, e, 'password'); return {ok: true}; });
post('/api/buyer/password/verify', async r => {
  const e = cleanEmail(r.body.email), pw = r.body.password;
  if (!pwOk(pw)) throw bad(400, 'Password minimal 8 karakter, mengandung huruf dan angka');
  await buyerOnly(r, e);
  await checkOtp(r, e, 'password', r.body.code);
  const id = await ensureUser(r, e), up = await r.sb.auth.admin.updateUserById(id, {password: pw, email_confirm: true});
  if (up.error) { console.error(up.error); throw bad(500, 'Gagal menyimpan password'); }
  return {ok: true};
});
// Magic link: email berisi tautan {origin}/#ml=TOKEN (token di fragment, tidak pernah masuk log server).
post('/api/buyer/magic/send', async r => {
  const e = cleanEmail(r.body.email); await buyerOnly(r, e);
  limit('ml:' + e, 5, 36e5);
  const [t, st] = await Promise.all([mintSession(r, e), settings(r)]);
  const link = `${siteOrigin(r)}/#ml=${encodeURIComponent(t.token_hash)}&t=${encodeURIComponent(t.type)}`;
  await sendMail(r, {to: e, subject: `Tautan masuk ${st.store_name}`, text: `Klik tautan berikut untuk masuk ke ${st.store_name} (sekali pakai, berlaku 1 jam):\n\n${link}\n\nJika Anda tidak memintanya, abaikan email ini.`});
  return {ok: true};
});

// ===== Harga, kupon, checkout =====
async function priceItems(r, list) {
  if (!Array.isArray(list) || !list.length || list.length > 20) throw bad(400, 'Keranjang kosong');
  const {data: P, error: pe} = await r.sb.from('products').select('id,name,category,price,stock').in('id', list.map(i => String(i?.id || '')));
  if (pe) { console.error(pe); throw bad(400, 'Produk tidak valid'); }
  let base = 0;
  const items = list.map(i => {
    const p = (P || []).find(x => x.id === i.id), n = Math.max(1, Math.min(99, i.qty | 0));
    if (!p) throw bad(400, 'Produk tidak ditemukan');
    if (p.stock !== -1 && p.stock < n) throw bad(409, p.name + ' stok tidak cukup');
    base += p.price * n;
    return {id: p.id, name: p.name, category: p.category, qty: n, price: p.price};
  });
  return {items, base};
}
async function findCoupon(r, raw, base) {
  const {data: c} = await r.sb.from('coupons').select('*').eq('code', String(raw).trim().toUpperCase()).eq('is_active', true).maybeSingle();
  if (!c) throw bad(400, 'Kode promo tidak ditemukan atau nonaktif');
  if (c.expires_at && new Date(c.expires_at) < new Date()) throw bad(400, 'Kode promo sudah kedaluwarsa');
  if (c.max_uses && c.used_count >= c.max_uses) throw bad(400, 'Kuota kode promo sudah habis');
  if (base < (c.min_purchase || 0)) throw bad(400, 'Minimal belanja ' + rp(c.min_purchase) + ' untuk kode ini');
  return {c, disc: c.discount_type === 'percent' ? Math.round(base * Math.min(100, c.discount_value) / 100) : Math.min(base, c.discount_value)};
}
post('/api/coupon/check', async r => {
  limit('cc:' + r.ip, 30, 6e4);
  const {base} = await priceItems(r, r.body.items), {c, disc} = await findCoupon(r, r.body.code, base);
  return {code: c.code, discount: disc, subtotal: base, total: base - disc};
});
const newRef = () => 'INV-' + Date.now().toString(36).toUpperCase() + randHex(2).toUpperCase();
async function checkout(r) {
  const u = await user(r), b = r.body;
  if (!b.agree) throw bad(400, 'Setujui Syarat & Ketentuan');
  limit('co:' + u.id, 10, 6e4);
  const st = await settings(r);
  if (st.maintenance_mode) throw bad(503, 'Toko sedang dalam pemeliharaan, coba lagi nanti');
  if (st.payments_enabled === false) throw bad(503, 'Pembayaran sedang dinonaktifkan');
  const {items, base} = await priceItems(r, b.items);
  let disc = 0, code = null, coupon = null;
  if (b.coupon) {
    const f = await findCoupon(r, b.coupon, base);
    const {data: claimed} = await r.sb.from('coupons').update({used_count: f.c.used_count + 1}).eq('id', f.c.id).eq('used_count', f.c.used_count).select('id');
    if (!claimed || !claimed.length) throw bad(409, 'Kupon baru saja habis dipakai, coba lagi');
    disc = f.disc; code = f.c.code; coupon = f.c;
  }
  const revert = () => coupon && r.sb.from('coupons').update({used_count: coupon.used_count}).eq('id', coupon.id).then(() => {}, () => {});
  try {
    const mode = st.payment_mode, uc = mode === 'tripay' ? 0 : 1 + randInt(999);
    const total = base - disc + uc, reference = newRef(), exp = new Date(Date.now() + 18e5);
    const row = {reference, user_id: u.id, email: u.email, items, base_amount: base, unique_code: uc, discount_amount: disc, coupon_code: code,
      total_amount: total, payment_mode: mode, payment_method: b.method ? String(b.method).slice(0, 20) : null, expires_at: exp.toISOString()};
    if (mode === 'tripay') {
      const E = r.env;
      if (!E.TRIPAY_PRIVATE_KEY || !E.TRIPAY_API_KEY || !E.TRIPAY_MERCHANT_CODE) throw bad(500, 'Tripay belum dikonfigurasi');
      const method = /^[A-Z0-9]{2,20}$/.test(String(b.method || '')) ? b.method : 'QRIS';
      const sig = await hmac(E.TRIPAY_PRIVATE_KEY, E.TRIPAY_MERCHANT_CODE + reference + total);
      const api = E.TRIPAY_MODE === 'production' ? 'https://tripay.co.id/api' : 'https://tripay.co.id/api-sandbox';
      const res = await fetch(api + '/transaction/create', {method: 'POST', headers: {Authorization: 'Bearer ' + E.TRIPAY_API_KEY, 'Content-Type': 'application/json'},
        body: JSON.stringify({method, merchant_ref: reference, amount: total, customer_name: u.email.split('@')[0], customer_email: u.email,
          order_items: items.map(i => ({name: i.name, price: i.price, quantity: i.qty})), expired_time: Math.floor(exp / 1e3), signature: sig})});
      const t = await res.json().catch(() => ({}));
      if (!t.success) throw bad(502, 'Tripay: ' + (t.message || 'gagal'));
      row.payment_method = method; row.payment_url = t.data.checkout_url;
    }
    const {data: o, error} = await r.sb.from('orders').insert(row).select().single();
    if (error) { console.error(error); throw bad(500, 'Gagal membuat pesanan'); }
    return {order: o};
  } catch (e) { await revert(); throw e; }
}
post('/api/checkout', checkout);
post('/api/checkout/tripay', checkout);
post('/api/order/:id/proof', async r => {
  const u = await user(r);
  await r.sb.from('orders').update({proof_note: String(r.body.note || '').slice(0, 500)}).eq('id', r.params.id).eq('user_id', u.id).eq('status', 'PENDING');
  return {ok: true};
});
get('/api/my', async r => {
  const u = await user(r);
  const [o, l] = await Promise.all([
    r.sb.from('orders').select('*').eq('user_id', u.id).order('created_at', {ascending: false}).limit(100),
    r.sb.from('licenses').select('id,license_key,order_id,product_id,max_devices,bound_devices,is_revoked,created_at').eq('user_id', u.id).order('created_at', {ascending: false})]);
  return {orders: must(o, 'memuat pesanan') || [], licenses: must(l, 'memuat lisensi') || []};
});

// ===== Fulfillment =====
const licKey = () => 'ESTORE-' + [0, 1, 2, 3].map(() => randHex(2).toUpperCase()).join('-');
const receipt = (r, o, keys, st) => sendMail(r, {to: o.email, subject: `Pesanan ${o.reference} lunas`,
  text: `Terima kasih!\n\n${o.items.map(i => `• ${i.name} ×${i.qty}`).join('\n')}\n\n${keys.length ? 'Lisensi:\n' + keys.join('\n') + '\n\n' : ''}Unduh file di menu "Pesanan" pada ${st.store_name}.`});
async function fulfillOrder(r, id) {
  const {data: o} = await r.sb.from('orders').update({status: 'PAID', paid_at: new Date().toISOString()}).eq('id', id).eq('status', 'PENDING').select().maybeSingle();
  if (!o) return null;
  const keys = [];
  for (const i of o.items) {
    await r.sb.rpc('decrement_stock', {p: i.id, q: i.qty});
    const {data: p} = await r.sb.from('products').select('has_license,max_devices,name').eq('id', i.id).maybeSingle();
    if (p?.has_license) for (let n = 0; n < i.qty; n++) {
      const k = licKey();
      await r.sb.from('licenses').insert({license_key: k, order_id: o.id, product_id: i.id, user_id: o.user_id, email: o.email, max_devices: p.max_devices || 1});
      keys.push(p.name + ': ' + k);
    }
  }
  const st = await settings(r);
  bg(r, receipt(r, o, keys, st));
  postDiscord(r, st.discord_webhook_sales, {embeds: [{title: 'Penjualan baru ' + o.reference, description: o.items.map(i => `• ${i.name} ×${i.qty}`).join('\n'), color: 0xe4e4e7, fields: [{name: 'Total', value: rp(o.total_amount), inline: true}]}]});
  return o;
}
async function onPaid(r, o, st) {
  if (!o) return;
  if (st.require_admin_approval) { await r.sb.from('orders').update({proof_note: 'Pembayaran masuk, menunggu approval admin'}).eq('id', o.id); return; }
  await fulfillOrder(r, o.id);
}
post('/api/webhook/tripay', async r => {
  if (!r.env.TRIPAY_PRIVATE_KEY) throw bad(500, 'Tripay belum dikonfigurasi');
  if (!safeEq(await hmac(r.env.TRIPAY_PRIVATE_KEY, r.raw || ''), r.headers['x-callback-signature'] || '')) throw bad(401, 'Signature salah');
  const {merchant_ref, status} = r.body;
  if (status === 'PAID') {
    const {data: o} = await r.sb.from('orders').select('*').eq('reference', merchant_ref).eq('status', 'PENDING').maybeSingle();
    await onPaid(r, o, await settings(r));
  } else if (status === 'EXPIRED' || status === 'FAILED') await r.sb.from('orders').update({status: 'EXPIRED'}).eq('reference', merchant_ref).eq('status', 'PENDING');
  return {success: true};
});
post('/api/webhook/mutasi', async r => {
  const st = await settings(r);
  if (!st.webhook_secret_key || !safeEq(r.headers['x-secret'] || r.body.secret || '', st.webhook_secret_key)) throw bad(401, 'Secret salah');
  const amt = parseInt(String(r.body.amount ?? '').replace(/\D/g, ''), 10);
  if (!Number.isFinite(amt)) throw bad(400, 'amount tidak valid');
  const {data: l} = await r.sb.from('orders').select('*').eq('status', 'PENDING').eq('total_amount', amt).gt('expires_at', new Date().toISOString());
  if (l?.length !== 1) return {matched: l?.length || 0};
  await onPaid(r, l[0], st);
  return {matched: 1};
});

// ===== Download & lisensi publik =====
get('/api/download/:oid/:pid', async r => {
  const u = await user(r);
  const {data: o} = await r.sb.from('orders').select('items,status,user_id').eq('id', r.params.oid).maybeSingle();
  if (!o || o.user_id !== u.id || o.status !== 'PAID' || !o.items.some(i => i.id === r.params.pid)) throw bad(403, 'Tidak berhak mengunduh');
  const {data: p} = await r.sb.from('products').select('delivery_type,file_path,external_url').eq('id', r.params.pid).maybeSingle();
  if (!p) throw bad(404, 'Produk tidak ditemukan');
  if (p.delivery_type === 'link') { if (!p.external_url) throw bad(404, 'Link belum tersedia'); return {url: p.external_url}; }
  if (!p.file_path) throw bad(404, 'File belum tersedia');
  const s = await r.sb.storage.from(BUCKET).createSignedUrl(p.file_path, 300, {download: true});
  if (s.error) throw bad(404, 'File belum tersedia');
  return {url: s.data.signedUrl};
});
post('/api/license/verify', async r => {
  limit('lv:' + r.ip, 60, 6e4);
  const {key: k, device: d} = r.body, ex = {...CORS};
  if (!k || !d) return json({valid: false, error: 'key & device wajib'}, 400, ex);
  const {data: l} = await r.sb.from('licenses').select('*').eq('license_key', String(k)).maybeSingle();
  if (!l || l.is_revoked) return json({valid: false}, 200, ex);
  if (r.body.product_id && r.body.product_id !== l.product_id) return json({valid: false}, 200, ex);
  let b = l.bound_devices || [];
  if (!b.includes(d)) {
    if (b.length >= l.max_devices) return json({valid: false, error: 'Batas perangkat tercapai'}, 200, ex);
    b = [...b, String(d)];
    await r.sb.from('licenses').update({bound_devices: b}).eq('id', l.id);
  }
  return json({valid: true, devices: b.length, max: l.max_devices}, 200, ex);
});

// ===== Tiket =====
const isAdm = async (r, u) => u.role === 'admin' && await deviceOk(r, u);
get('/api/tickets', async r => {
  const u = await user(r), all = await isAdm(r, u);
  let q = r.sb.from('tickets').select('*,ticket_messages(*)').order('created_at', {ascending: false}).limit(100);
  if (!all) q = q.eq('user_id', u.id);
  return must(await q, 'memuat tiket') || [];
});
post('/api/tickets', async r => {
  const u = await user(r), s = String(r.body.subject || '').trim().slice(0, 120), b = String(r.body.body || '').trim().slice(0, 2000);
  if (!s || !b) throw bad(400, 'Subjek dan pesan wajib diisi');
  limit('tk:' + u.id, 5, 36e5);
  const t = must(await r.sb.from('tickets').insert({user_id: u.id, email: u.email, subject: s}).select().single(), 'membuat tiket');
  must(await r.sb.from('ticket_messages').insert({ticket_id: t.id, sender_role: 'buyer', body: b}), 'menyimpan pesan');
  return {ok: true};
});
post('/api/tickets/:id/:act', async r => {
  const u = await user(r), all = await isAdm(r, u);
  const {data: t} = await r.sb.from('tickets').select('id,user_id').eq('id', r.params.id).maybeSingle();
  if (!t || (!all && t.user_id !== u.id)) throw bad(404, 'Tiket tidak ditemukan');
  if (r.params.act === 'close') { await r.sb.from('tickets').update({status: 'CLOSED'}).eq('id', t.id); return {ok: true}; }
  if (r.params.act !== 'reply') throw bad(400, 'Aksi tidak dikenal');
  const body = String(r.body.body || '').trim().slice(0, 2000);
  if (!body) throw bad(400, 'Pesan kosong');
  must(await r.sb.from('ticket_messages').insert({ticket_id: t.id, sender_role: all ? 'admin' : 'buyer', body}), 'mengirim balasan');
  await r.sb.from('tickets').update({status: 'OPEN'}).eq('id', t.id);
  return {ok: true};
});

// ===== ADMIN: produk =====
function cleanProduct(b) {
  const s = (k, n = 4000) => { const v = String(b[k] ?? '').trim(); return v ? v.slice(0, n) : null; };
  const i = (k, d = null) => { if (b[k] === '' || b[k] == null) return d; const n = Math.trunc(Number(b[k])); return Number.isFinite(n) ? n : d; };
  const name = s('name', 120);
  if (!name) throw bad(400, 'Nama produk wajib diisi');
  const price = i('price', 0);
  if (price < 0) throw bad(400, 'Harga tidak valid');
  const img = s('image_url', 1000), ext = s('external_url', 1000), dt = b.delivery_type === 'link' ? 'link' : 'file';
  if (img && !urlOk(img)) throw bad(400, 'URL gambar harus diawali http(s)://');
  if (ext && !urlOk(ext)) throw bad(400, 'Link eksternal harus diawali http(s)://');
  if (dt === 'link' && !ext) throw bad(400, 'Isi link eksternal atau pilih pengiriman File');
  return {name, category: s('category', 60) || 'Digital Lainnya', badge: s('badge', 24), price, strike_price: i('strike_price'),
    stock: Math.max(-1, i('stock', -1)), version: s('version', 40), compat: s('compat', 200), changelog: s('changelog'), description: s('description'),
    image_url: img, gallery: (Array.isArray(b.gallery) ? b.gallery : []).filter(urlOk).slice(0, 8), delivery_type: dt,
    file_path: s('file_path', 300), external_url: ext, has_license: !!b.has_license, max_devices: Math.max(1, i('max_devices', 1)), auto_update: b.auto_update !== false};
}
async function notifyUpdate(r, p) {
  const st = await settings(r);
  const e = {title: `${p.name} v${p.version || '1.0'}`, description: (p.changelog || 'Pembaruan baru tersedia!').slice(0, 1500), color: 0xe4e4e7,
    fields: [{name: 'Harga', value: rp(p.price), inline: true}, {name: 'Kategori', value: p.category, inline: true}]};
  if (urlOk(p.image_url)) e.thumbnail = {url: p.image_url};
  postDiscord(r, st.discord_webhook_releases, {embeds: [e]});
  if (!p.auto_update) return 0;
  const {data: O} = await r.sb.from('orders').select('email').eq('status', 'PAID').contains('items', [{id: p.id}]).limit(200);
  const mails = [...new Set((O || []).map(x => x.email))].slice(0, 40); // batas subrequest Workers
  for (const to of mails) await sendMail(r, {to, subject: `Pembaruan ${p.name} v${p.version || ''}`.trim(),
    text: `Versi baru ${p.name}${p.version ? ' v' + p.version : ''} sudah tersedia.\n\n${p.changelog || ''}\n\nUnduh ulang gratis di menu "Pesanan" pada ${st.store_name}.`}).catch(e2 => console.error('notify', e2.message));
  return mails.length;
}
get('/api/admin/products', async r => { await admin(r); return must(await r.sb.from('products').select('*').order('created_at', {ascending: false}), 'memuat produk') || []; });
post('/api/admin/products/save', async r => {
  await admin(r);
  const row = cleanProduct(r.body), id = String(r.body.id || ''), now = new Date().toISOString();
  let old = null;
  if (id) { old = (await r.sb.from('products').select('version,file_path').eq('id', id).maybeSingle()).data; if (!old) throw bad(404, 'Produk tidak ditemukan'); }
  const q = id ? r.sb.from('products').update({...row, updated_at: now}).eq('id', id) : r.sb.from('products').insert(row);
  const p = must(await q.select().single(), 'menyimpan produk');
  const changed = !!old && ((old.version || '') !== (p.version || '') || (old.file_path || '') !== (p.file_path || ''));
  if (changed) bg(r, notifyUpdate(r, p));
  return {product: p, notified: changed};
});
post('/api/admin/products/:id/duplicate', async r => {
  await admin(r);
  const {data: p} = await r.sb.from('products').select('*').eq('id', r.params.id).maybeSingle();
  if (!p) throw bad(404, 'Produk tidak ditemukan');
  const {id, created_at, updated_at, ...c} = p;
  return {product: must(await r.sb.from('products').insert({...c, name: (c.name + ' (Salinan)').slice(0, 120)}).select().single(), 'menduplikat produk')};
});
post('/api/admin/products/:id/delete', async r => { await admin(r); must(await r.sb.from('products').delete().eq('id', r.params.id), 'menghapus produk'); return {ok: true}; });
post('/api/admin/announce', async r => {
  await admin(r);
  const {data: p} = await r.sb.from('products').select('*').eq('id', String(r.body.id || '')).maybeSingle();
  if (!p) throw bad(404, 'Produk tidak ditemukan');
  return {ok: true, emailed: await notifyUpdate(r, p)};
});

// ===== ADMIN: upload (gambar publik / file privat) =====
post('/api/admin/upload', async r => {
  await admin(r);
  let form;
  try { form = await r.req.formData(); } catch { throw bad(400, 'Form upload tidak valid'); }
  const f = form.get('file'), img = r.query.kind === 'image';
  if (!f || typeof f === 'string' || typeof f.arrayBuffer !== 'function') throw bad(400, 'File wajib dilampirkan');
  if (f.size > (img ? MAX_IMG : MAX_UPLOAD)) throw bad(413, img ? 'Gambar terlalu besar (maks 5 MB)' : 'File terlalu besar untuk jalur server (maks 25 MB)');
  const name = String(f.name || 'file').replace(/[^\w.\-]/g, '_').slice(-100), ext = (name.split('.').pop() || '').toLowerCase();
  if (!(img ? IMG_EXTS : EXTS).includes(ext)) throw bad(400, 'Tipe file tidak diizinkan (' + (img ? IMG_EXTS : EXTS).join(', ') + ')');
  const path = Date.now() + '-' + randHex(3) + '-' + name, bucket = img ? IMG_BUCKET : BUCKET;
  const up = await r.sb.storage.from(bucket).upload(path, f, {contentType: f.type || (img ? 'image/' + ext : 'application/octet-stream'), upsert: true});
  if (up.error) { console.error(up.error); throw bad(500, 'Gagal mengunggah ke Supabase Storage: ' + (up.error.message || '') + ' — pastikan schema.sql sudah dijalankan'); }
  return img ? {path, url: r.sb.storage.from(bucket).getPublicUrl(path).data.publicUrl} : {path};
});

// ===== ADMIN: kupon =====
get('/api/admin/coupons', async r => { await admin(r); return must(await r.sb.from('coupons').select('*').order('created_at', {ascending: false}), 'memuat kupon') || []; });
post('/api/admin/coupons/save', async r => {
  await admin(r);
  const b = r.body, code = String(b.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
  if (code.length < 3) throw bad(400, 'Kode minimal 3 karakter (A-Z, 0-9)');
  const type = b.discount_type === 'fixed' ? 'fixed' : 'percent', val = Math.trunc(Number(b.discount_value));
  if (!(val > 0) || (type === 'percent' && val > 100)) throw bad(400, 'Nilai diskon tidak valid');
  const mu = b.max_uses === '' || b.max_uses == null ? null : Math.max(1, Math.trunc(Number(b.max_uses)));
  const exp = b.expires_at ? new Date(b.expires_at) : null;
  if (exp && isNaN(exp)) throw bad(400, 'Tanggal kedaluwarsa tidak valid');
  const row = {code, discount_type: type, discount_value: val, min_purchase: Math.max(0, Math.trunc(Number(b.min_purchase) || 0)), max_uses: mu, expires_at: exp ? exp.toISOString() : null, is_active: b.is_active !== false};
  const res = b.id ? await r.sb.from('coupons').update(row).eq('id', String(b.id)) : await r.sb.from('coupons').insert(row);
  if (res.error) throw bad(res.error.code === '23505' ? 409 : 500, res.error.code === '23505' ? 'Kode sudah ada' : 'Gagal menyimpan kupon');
  return {ok: true};
});
post('/api/admin/coupons/:id/delete', async r => { await admin(r); must(await r.sb.from('coupons').delete().eq('id', r.params.id), 'menghapus kupon'); return {ok: true}; });

// ===== ADMIN: pesanan =====
get('/api/admin/orders', async r => {
  await admin(r);
  let q = r.sb.from('orders').select('*').order('created_at', {ascending: false}).limit(150);
  if (['PAID', 'PENDING', 'EXPIRED'].includes(r.query.status)) q = q.eq('status', r.query.status);
  const s = String(r.query.q || '').replace(/[^\w@.\- ]/g, '').trim();
  if (s) q = q.or(`reference.ilike.%${s}%,email.ilike.%${s}%`);
  return must(await q, 'memuat pesanan') || [];
});
post('/api/admin/orders/:id/approve', async r => { await admin(r); return {ok: !!(await fulfillOrder(r, r.params.id))}; });
post('/api/admin/orders/:id/resend', async r => {
  await admin(r);
  const {data: o} = await r.sb.from('orders').select('*').eq('id', r.params.id).maybeSingle();
  if (!o || o.status !== 'PAID') throw bad(400, 'Hanya pesanan PAID yang bisa dikirim ulang');
  const {data: L} = await r.sb.from('licenses').select('license_key,product_id').eq('order_id', o.id);
  const keys = (L || []).map(l => (o.items.find(i => i.id === l.product_id)?.name || 'Lisensi') + ': ' + l.license_key);
  await receipt(r, o, keys, await settings(r));
  return {ok: true};
});

// ===== ADMIN: lisensi, perangkat, pengaturan =====
get('/api/admin/licenses', async r => {
  await admin(r);
  let q = r.sb.from('licenses').select('*').order('created_at', {ascending: false}).limit(200);
  const s = String(r.query.q || '').replace(/[^\w@.\- ]/g, '').trim();
  if (s) q = q.or(`license_key.ilike.%${s}%,email.ilike.%${s}%`);
  return must(await q, 'memuat lisensi') || [];
});
post('/api/admin/licenses/:id/:act', async r => {
  await admin(r);
  const a = r.params.act, p = a === 'reset' ? {bound_devices: []} : a === 'revoke' ? {is_revoked: true} : a === 'restore' ? {is_revoked: false} : null;
  if (!p) throw bad(400, 'Aksi tidak dikenal');
  must(await r.sb.from('licenses').update(p).eq('id', r.params.id), 'memperbarui lisensi');
  return {ok: true};
});
get('/api/admin/devices', async r => {
  const u = await admin(r);
  return {current: String(r.headers['x-device-id'] || ''), devices: must(await r.sb.from('verified_devices').select('device_id,created_at').eq('user_id', u.id).order('created_at', {ascending: false}), 'memuat perangkat') || []};
});
post('/api/admin/devices/delete', async r => { const u = await admin(r); must(await r.sb.from('verified_devices').delete().eq('user_id', u.id).eq('device_id', String(r.body.device_id || '')), 'menghapus perangkat'); return {ok: true}; });
get('/api/admin/settings', async r => { await admin(r); return await settings(r); });
post('/api/admin/settings/save', async r => {
  await admin(r);
  const b = r.body, s = (k, n = 2000) => { const v = String(b[k] ?? '').trim(); return v ? v.slice(0, n) : null; };
  const row = {store_name: s('store_name', 60) || 'Estore', store_logo_url: s('store_logo_url', 1000), tagline: s('tagline', 140), banner_text: s('banner_text', 200),
    whatsapp_url: s('whatsapp_url', 300), discord_invite_url: s('discord_invite_url', 300), terms_text: s('terms_text'),
    payment_mode: ['manual', 'qris_auto', 'tripay'].includes(b.payment_mode) ? b.payment_mode : 'manual', require_admin_approval: !!b.require_admin_approval,
    maintenance_mode: !!b.maintenance_mode, payments_enabled: b.payments_enabled !== false, manual_qris_url: s('manual_qris_url', 1000), manual_bank_info: s('manual_bank_info'),
    discord_webhook_sales: s('discord_webhook_sales', 500), discord_webhook_releases: s('discord_webhook_releases', 500), updated_at: new Date().toISOString()};
  must(await r.sb.from('store_settings').update(row).eq('id', 1), 'menyimpan pengaturan');
  return {ok: true};
});

// ===== ADMIN: statistik & CSV =====
get('/api/admin/stats', async r => {
  await admin(r);
  const n = r.query.days === '30' ? 30 : 7, from = new Date();
  from.setUTCHours(0, 0, 0, 0); from.setTime(from.getTime() - (n - 1) * 864e5);
  const [o, pend, prod, lic] = await Promise.all([
    r.sb.from('orders').select('total_amount,items,paid_at').eq('status', 'PAID').gte('paid_at', from.toISOString()),
    r.sb.from('orders').select('id', {count: 'exact', head: true}).eq('status', 'PENDING'),
    r.sb.from('products').select('id', {count: 'exact', head: true}),
    r.sb.from('licenses').select('id', {count: 'exact', head: true}).eq('is_revoked', false)]);
  const day = {}, cat = {};
  for (let i = 0; i < n; i++) { const d = new Date(from.getTime() + i * 864e5).toISOString().slice(0, 10); day[d] = {date: d, revenue: 0, sales: 0}; }
  let revenue = 0, sales = 0;
  (must(o, 'memuat statistik') || []).forEach(x => {
    const d = String(x.paid_at).slice(0, 10);
    revenue += x.total_amount; sales++;
    if (day[d]) { day[d].revenue += x.total_amount; day[d].sales++; }
    x.items.forEach(i => { cat[i.category] = (cat[i.category] || 0) + i.price * i.qty; });
  });
  return {daily: Object.values(day), categories: Object.entries(cat).map(([name, revenue2]) => ({name, revenue: revenue2})).sort((a, b) => b.revenue - a.revenue),
    totals: {revenue, sales, pending: pend.count || 0, products: prod.count || 0, licenses: lic.count || 0}};
});
get('/api/admin/report.csv', async r => {
  await admin(r);
  const o = must(await r.sb.from('orders').select('*').eq('status', 'PAID').order('paid_at', {ascending: false}), 'memuat laporan') || [];
  const c = v => '"' + String(v ?? '').replace(/"/g, '""').replace(/^[=+\-@]/, "'$&") + '"';
  const head = ['Referensi', 'Email', 'Item', 'Subtotal', 'Diskon', 'Kode Unik', 'Total', 'Metode', 'Dibayar'].map(c).join(',');
  const rows = o.map(x => [x.reference, x.email, x.items.map(i => i.name + ' x' + i.qty).join('; '), x.base_amount, x.discount_amount, x.unique_code, x.total_amount, x.payment_mode, x.paid_at].map(c).join(','));
  return new Response('\ufeff' + [head, ...rows].join('\n'), {headers: {...SEC, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="laporan-penjualan.csv"', 'Cache-Control': 'no-store'}});
});

// ---------- dispatcher /api ----------
async function api(req, env, ctx, url) {
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (req.method === 'OPTIONS' && path === '/api/license/verify') return new Response(null, {status: 204, headers: {...SEC, ...CORS}});
  let hit = null, wrongMethod = false;
  for (const [m, p, f] of routes) {
    const params = match(p, path);
    if (!params) continue;
    if (m !== req.method) { wrongMethod = true; continue; }
    hit = {f, params}; break;
  }
  if (!hit) return json({error: wrongMethod ? 'Method tidak diizinkan' : 'Endpoint tidak ditemukan'}, wrongMethod ? 405 : 404);
  try {
    let raw = '', body = {};
    if (req.method === 'POST' && !(req.headers.get('content-type') || '').startsWith('multipart/')) {
      raw = await req.text();
      if (raw) { try { body = JSON.parse(raw); } catch { throw bad(400, 'JSON tidak valid'); } }
      if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
    }
    const headers = Object.fromEntries([...req.headers].map(([k, v]) => [k.toLowerCase(), v]));
    const r = {req, env, ctx, url, headers, raw, body, params: hit.params, query: Object.fromEntries(url.searchParams),
      ip: headers['cf-connecting-ip'] || 'unknown',
      admins: (env.ADMIN_EMAILS || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean),
      get sb() { return sbOf(env); }};
    const out = await hit.f(r);
    return out instanceof Response ? out : json(out);
  } catch (e) {
    const status = e.status || 500;
    if (status >= 500) console.error(e);
    return json({error: status < 500 || e.expose ? e.message : 'Terjadi kesalahan server'}, status);
  }
}

// ---------- aset statis + fallback SPA ----------
async function serveAsset(req, env, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Method Not Allowed', {status: 405, headers: {...SEC, Allow: 'GET, HEAD'}});
  if (!env.ASSETS) return new Response('Binding ASSETS tidak ada: periksa [assets] di wrangler.toml', {status: 500});
  let res = await env.ASSETS.fetch(req);
  if (res.status === 404 && ((req.headers.get('accept') || '').includes('text/html') || !(url.pathname.split('/').pop() || '').includes('.')))
    res = await env.ASSETS.fetch(new Request(new URL('/', url), {method: 'GET', headers: req.headers}));
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SEC)) out.headers.set(k, v);
  return out;
}

export default {
  async fetch(req, env, ctx) {
    try {
      const url = new URL(req.url);
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return await api(req, env, ctx, url);
      return await serveAsset(req, env, url);
    } catch (e) { console.error(e); return json({error: 'Terjadi kesalahan server'}, 500); }
  },
  async scheduled(event, env, ctx) {
    try {
      const sb = sbOf(env), now = new Date().toISOString();
      const a = await sb.from('orders').update({status: 'EXPIRED'}).eq('status', 'PENDING').lt('expires_at', now);
      const b = await sb.from('otp_codes').delete().lt('expires_at', now);
      if (a.error || b.error) console.error('cron', a.error || b.error);
    } catch (e) { console.error('cron', e); }
  }
};
