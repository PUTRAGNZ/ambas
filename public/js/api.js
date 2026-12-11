/* Estore API client v3.1 — butuh supabase.js (UMD) sebelum file ini.
   Supabase JS hanya mengurus SESI login; seluruh data lewat /api/* (relative path → otomatis ikut domain Netlify / Workers / Node).
   Mendukung: Email OTP, Email+Password (daftar via OTP), Magic Link, Guest checkout (OTP), "ingat perangkat ini", keluar semua perangkat. */
(() => {
const LS = localStorage, SS = (() => { try { return sessionStorage; } catch { return LS; } })();
let sb, ready, net = 'wait';
const bus = new EventTarget();
const setNet = s => { if (net !== s) { net = s; bus.dispatchEvent(new CustomEvent('net', { detail: s })); } };
window.addEventListener('online', () => setNet('ok')); window.addEventListener('offline', () => setNet('off'));

// ID perangkat (dipakai verifikasi OTP admin per-perangkat). Dipertahankan saat logout.
const dev = () => {
  let d = LS.getItem('estore.device');
  if (!d || d.length < 32) { d = crypto.randomUUID() + crypto.randomUUID(); LS.setItem('estore.device', d); }
  return d;
};
// "Ingat perangkat ini": ON → sesi di localStorage (persisten), OFF → sessionStorage (hilang saat tab ditutup).
const remember = () => LS.getItem('estore.remember') !== '0';
const setRemember = v => LS.setItem('estore.remember', v ? '1' : '0');
const store = {
  getItem: k => LS.getItem(k) ?? SS.getItem(k),
  setItem: (k, v) => { const [a, b] = remember() ? [LS, SS] : [SS, LS]; a.setItem(k, v); b.removeItem(k); },
  removeItem: k => { LS.removeItem(k); SS.removeItem(k); }
};

async function init() {
  if (ready) return ready;
  ready = (async () => {
    if (typeof supabase === 'undefined' || !supabase.createClient) throw new Error('Library Supabase gagal dimuat. Periksa koneksi internet atau ad-blocker, lalu muat ulang.');
    let r;
    try { r = await fetch('/api/config'); } catch { setNet('off'); throw new Error('Backend tidak dapat dihubungi. Pastikan worker.js / server.js berjalan dan redirect /api/* di netlify.toml sudah benar.'); }
    const c = await r.json().catch(() => null);
    if (!r.ok || !c || !c.url || !c.anon) { setNet('off'); throw new Error((c && c.error) || 'Backend belum aktif: isi SUPABASE_URL & SUPABASE_ANON_KEY.'); }
    setNet('ok');
    sb = supabase.createClient(c.url, c.anon, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storage: store, storageKey: 'estore.auth' } });
    sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') bus.dispatchEvent(new CustomEvent('signedout')); });
    return sb;
  })();
  ready.catch(() => { ready = null; });
  return ready;
}
async function tok() { await init(); const { data } = await sb.auth.getSession(); return data.session?.access_token; }

async function call(path, { method = 'GET', body, form, raw } = {}) {
  let t; try { t = await tok(); } catch { t = null; }
  const h = { 'X-Device-Id': dev(), ...(t ? { Authorization: 'Bearer ' + t } : {}) };
  if (!form) h['Content-Type'] = 'application/json';
  let r;
  try { r = await fetch(path, { method, headers: h, body: form || (body ? JSON.stringify(body) : undefined) }); }
  catch { setNet('off'); throw new Error('Koneksi terputus. Periksa internet Anda lalu coba lagi.'); }
  setNet('ok');
  if (raw) return r;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && t) await sb.auth.signOut().catch(() => {});
    throw Object.assign(new Error(j.error || 'Permintaan gagal (' + r.status + ')'), { status: r.status });
  }
  return j;
}
const P = (path, body) => call(path, { method: 'POST', body: body || {} });
const Q = o => { const s = new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString(); return s ? '?' + s : ''; };

const API = {
  init, call, device: dev, remember, setRemember, bus,
  get net() { return net; },
  // ----- sesi (peran dibaca dari database lewat /api/me) -----
  async session() {
    await init();
    const { data } = await sb.auth.getSession();
    if (!data.session) return null;
    try { return await call('/api/me'); } catch (e) { if (e.status === 401) return null; throw e; }
  },
  async logout() { await init(); await sb.auth.signOut(); },
  async logoutAll() { await init(); const { error } = await sb.auth.signOut({ scope: 'global' }); if (error) await sb.auth.signOut(); },
  async openSession(token_hash, type) {
    await init();
    const { error } = await sb.auth.verifyOtp({ token_hash, type: type || 'magiclink' });
    if (error) throw new Error('Tautan/kode sudah tidak berlaku. Minta yang baru.');
    return API.session();
  },
  // ----- pembeli: Email OTP (juga dipakai Guest checkout) -----
  buyerSend: email => P('/api/buyer/otp/send', { email }),
  async buyerVerify(email, code) { const r = await P('/api/buyer/otp/verify', { email, code }); return API.openSession(r.token_hash, r.type); },
  // ----- pembeli: Email + Password (daftar / reset diverifikasi OTP) -----
  passwordSend: email => P('/api/buyer/password/send', { email }),
  passwordVerify: (email, code, password) => P('/api/buyer/password/verify', { email, code, password }),
  async passwordLogin(email, password) {
    await init();
    const { error } = await sb.auth.signInWithPassword({ email: String(email).trim(), password });
    if (error) throw new Error('Email atau password salah');
    const me = await API.session();
    if (!me) throw new Error('Sesi gagal dibuat, coba lagi');
    return me;
  },
  // ----- pembeli: Magic Link -----
  magicSend: email => P('/api/buyer/magic/send', { email, origin: location.origin }),
  // ----- admin: password → OTP perangkat (sekali per perangkat) -----
  adminOtp: () => P('/api/admin/otp/send'),
  async adminVerify(code) { await P('/api/admin/otp/verify', { code, device: dev() }); return API.session(); },
  async forgotPassword(email) { await init(); const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin }); if (error) throw error; },
  async changePassword(pw) { await init(); if (pw.length < 8) throw new Error('Minimal 8 karakter'); const { error } = await sb.auth.updateUser({ password: pw }); if (error) throw error; },
  // ----- toko publik -----
  catalog: () => call('/api/catalog'),
  store: () => call('/api/store'),
  reviews: pid => call('/api/reviews/' + pid),
  addReview: r => P('/api/reviews', r),
  couponCheck: (code, items) => P('/api/coupon/check', { code, items }),
  checkout: b => P('/api/checkout', b),
  proof: (id, note) => P(`/api/order/${id}/proof`, { note }),
  my: () => call('/api/my'),
  async downloadUrl(oid, pid) { return (await call(`/api/download/${oid}/${pid}`)).url; },
  tickets: () => call('/api/tickets'),
  newTicket: (subject, body) => P('/api/tickets', { subject, body }),
  ticketReply: (id, body) => P(`/api/tickets/${id}/reply`, { body }),
  ticketClose: id => P(`/api/tickets/${id}/close`),
  // ----- admin -----
  stats: d => call('/api/admin/stats?days=' + d),
  products: () => call('/api/admin/products'),
  saveProduct: p => P('/api/admin/products/save', p),
  dupProduct: id => P(`/api/admin/products/${id}/duplicate`),
  delProduct: id => P(`/api/admin/products/${id}/delete`),
  announce: id => P('/api/admin/announce', { id }),
  coupons: () => call('/api/admin/coupons'),
  saveCoupon: c => P('/api/admin/coupons/save', c),
  delCoupon: id => P(`/api/admin/coupons/${id}/delete`),
  orders: (status, q) => call('/api/admin/orders' + Q({ status, q })),
  approve: id => P(`/api/admin/orders/${id}/approve`),
  resendOrder: id => P(`/api/admin/orders/${id}/resend`),
  licenses: q => call('/api/admin/licenses' + Q({ q })),
  licenseAct: (id, a) => P(`/api/admin/licenses/${id}/${a}`),
  devices: () => call('/api/admin/devices'),
  delDevice: device_id => P('/api/admin/devices/delete', { device_id }),
  settings: () => call('/api/admin/settings'),
  saveSettings: s => P('/api/admin/settings/save', s),
  async uploadImage(file) { const f = new FormData(); f.append('file', file, file.name); return call('/api/admin/upload?kind=image', { method: 'POST', form: f }); },
  async uploadFile(file) {
    if (file.size <= 25 * 1024 * 1024) { const f = new FormData(); f.append('file', file, file.name); return (await call('/api/admin/upload?kind=file', { method: 'POST', form: f })).path; }
    await init(); // >25MB: langsung ke Supabase Storage (diizinkan RLS untuk admin)
    const path = Date.now() + '-' + file.name.replace(/[^\w.\-]/g, '_');
    const { error } = await sb.storage.from('digital-products').upload(path, file, { upsert: true });
    if (error) throw new Error('Upload gagal: ' + error.message);
    return path;
  },
  async downloadCsv() {
    const r = await call('/api/admin/report.csv', { raw: true });
    if (!r.ok) throw new Error('Gagal mengunduh laporan');
    const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = 'laporan-penjualan.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
};
window.API = API;
})();
