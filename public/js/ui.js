/* Estore v3.1 — ui.js: helper bersama, ikon, modal, drawer, toast, delegasi aksi. Namespace global: ES */
(() => {
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const rp = n => 'Rp' + Math.round(Number(n) || 0).toLocaleString('id-ID');
const fmtDate = d => { try { return new Date(d).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return ''; } };
const val = id => { const e = document.getElementById(id); return e ? (e.type === 'checkbox' ? e.checked : e.value) : ''; };
const debounce = (f, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };
const emailOk = v => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(String(v || '').trim());
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* penyimpanan penuh/diblokir */ } };

/* ---------- ikon (stroke 24px) ---------- */
const ICONS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  bag: 'M6 7h12l-1 13H7zM9 7a3 3 0 0 1 6 0',
  receipt: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.6 9.6a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1.1.8-1.1 1.6M12 17h.01',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.6-6 8-6s8 2 8 6',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  heart: 'M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.500l7 7z',
  x: 'M6 6l12 12M18 6 6 18',
  check: 'M5 12.5l4.500 4.500L19 7.500',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  download: 'M12 3v12M7 11l5 5 5-5M4 21h16',
  key: 'M21 2l-2 2M11.400 11.600a5.500 5.500 0 1 1-7.800 7.800 5.500 5.500 0 0 1 7.800-7.800zM11.400 11.600 15.500 7.500M15.500 7.500l3 3L22 7l-3-3',
  star: 'M12 3l2.800 5.700 6.200.9-4.500 4.400 1.100 6.200L12 17.200 6.400 20.200l1.100-6.200L3 9.600l6.200-.9z',
  tag: 'M3 12V4h8l10 10-8 8zM7.500 8h.01',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
  lock: 'M6 11h12v10H6zM8 11V8a4 4 0 0 1 8 0v3',
  mail: 'M3 6h18v12H3zM3 7l9 7 9-7',
  eye: 'M2 12s3.500-7 10-7 10 7 10 7-3.500 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeoff: 'M3 3l18 18M10.600 6.100A10 10 0 0 1 12 6c6.500 0 10 6 10 6a17 17 0 0 1-3.200 3.800M6.600 6.700C3.800 8.500 2 12 2 12s3.500 6 10 6a9.700 9.700 0 0 0 3.900-.8M9.900 9.900a3 3 0 0 0 4.200 4.200',
  chev: 'M6 9l6 6 6-6',
  logout: 'M10 4H5v16h5M15 8l4 4-4 4M19 12H9',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.500 6.500l4 4',
  upload: 'M12 16V4M7 8l5-5 5 5M4 21h16',
  refresh: 'M20 11a8 8 0 1 0-2.300 5.700M20 4v7h-7',
  link: 'M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1',
  box: 'M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.400 15a1.700 1.700 0 0 0 .3 1.800l.1.1a2 2 0 1 1-2.800 2.800l-.1-.1a1.700 1.700 0 0 0-1.800-.3 1.700 1.700 0 0 0-1 1.500V21a2 2 0 1 1-4 0v-.1a1.700 1.700 0 0 0-1.100-1.500 1.700 1.700 0 0 0-1.800.3l-.1.100a2 2 0 1 1-2.800-2.800l.1-.1a1.700 1.700 0 0 0 .3-1.800 1.700 1.700 0 0 0-1.500-1H3a2 2 0 1 1 0-4h.1a1.700 1.700 0 0 0 1.500-1.100 1.700 1.700 0 0 0-.3-1.800l-.1-.1a2 2 0 1 1 2.800-2.800l.1.1a1.700 1.700 0 0 0 1.800.3H9a1.700 1.700 0 0 0 1-1.500V3a2 2 0 1 1 4 0v.1a1.700 1.700 0 0 0 1 1.500 1.700 1.700 0 0 0 1.800-.3l.1-.1a2 2 0 1 1 2.800 2.800l-.1.100a1.700 1.700 0 0 0-.3 1.800V9a1.700 1.700 0 0 0 1.500 1H21a2 2 0 1 1 0 4h-.1a1.700 1.700 0 0 0-1.500 1z',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  device: 'M7 2h10v20H7zM11 18h2',
  chat: 'M4 5h16v11H9l-5 4z',
  percent: 'M19 5 5 19M7 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  sparkle: 'M12 3l1.800 5.200L19 10l-5.200 1.800L12 17l-1.800-5.200L5 10l5.200-1.800z',
  ext: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  image: 'M4 5h16v14H4zM8 10a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3zM4 17l5-5 4 4 3-3 4 4',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  filter: 'M4 6h16M7 12h10M10 18h4'
};
const ic = (n, c = '') => `<svg class="i ${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[n] || ''}"/></svg>`;

/* ---------- gambar & placeholder ---------- */
const hue = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const ph = (name, cls = '') => `<div class="ph ${cls}" style="--h:${hue(name)}" aria-hidden="true">${esc((String(name).trim()[0] || '·').toUpperCase())}</div>`;
const pic = (p, cls = '', eager) => p.image_url
  ? `<img class="${cls}" src="${esc(p.image_url)}" alt="${esc(p.name)}" data-n="${esc(p.name)}" data-c="${cls}" ${eager ? '' : 'loading="lazy"'} decoding="async">`
  : ph(p.name, cls);
document.addEventListener('error', e => {
  const t = e.target; if (!t || t.tagName !== 'IMG' || !t.dataset.n || t.dataset.fb) return;
  t.dataset.fb = '1'; const d = document.createElement('div'); d.innerHTML = ph(t.dataset.n, t.dataset.c || ''); t.replaceWith(d.firstChild);
}, true);

/* ---------- builder form ---------- */
const fld = (id, label, v = '', o = {}) => `<label class="fld" for="${id}"><span>${label}</span><input class="inp" id="${id}" type="${o.type || 'text'}" value="${esc(v)}"${o.ph ? ` placeholder="${esc(o.ph)}"` : ''}${o.list ? ` list="${o.list}"` : ''}${o.attr ? ' ' + o.attr : ''}></label>`;
const area = (id, label, v = '', rows = 3, ph2 = '') => `<label class="fld" for="${id}"><span>${label}</span><textarea class="inp" id="${id}" rows="${rows}"${ph2 ? ` placeholder="${esc(ph2)}"` : ''}>${esc(v)}</textarea></label>`;
const sel = (id, label, opts, v) => `<label class="fld" for="${id}"><span>${label}</span><select class="inp" id="${id}">${opts.map(([k, t]) => `<option value="${esc(k)}"${String(k) === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
const chk = (id, label, on) => `<label class="chk"><input type="checkbox" id="${id}"${on ? ' checked' : ''}><span class="bx">${ic('check')}</span><span>${label}</span></label>`;
const tagStatus = s => `<span class="tag ${s === 'PAID' ? 'ok' : s === 'PENDING' ? 'warn' : s === 'OPEN' ? 'info' : 'bad'}">${esc(s === 'PAID' ? 'Lunas' : s === 'PENDING' ? 'Menunggu' : s === 'EXPIRED' ? 'Kedaluwarsa' : s === 'OPEN' ? 'Terbuka' : s === 'CLOSED' ? 'Ditutup' : s)}</span>`;
const skel = (n = 3) => Array.from({ length: n }, () => '<div class="sk"></div>').join('');

/* ---------- salin ---------- */
async function copy(t) {
  try { await navigator.clipboard.writeText(t); }
  catch { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch { /* diabaikan */ } a.remove(); }
  toast('Disalin ke clipboard', 'ok');
}

/* ---------- toast ---------- */
function toast(msg, kind = '') {
  const box = $('#toasts'); if (!box) return;
  while (box.children.length >= 3) box.firstChild.remove();
  const el = document.createElement('div');
  el.className = 'toast glass blur ' + kind; el.setAttribute('role', kind === 'err' ? 'alert' : 'status');
  el.innerHTML = `<span class="td">${ic(kind === 'err' ? 'x' : kind === 'ok' ? 'check' : 'sparkle')}</span><span>${esc(msg)}</span>`;
  box.appendChild(el); Motion.toastIn(el);
  let gone = false; const rm = () => { if (gone) return; gone = true; Motion.toastOut(el, () => el.remove()); };
  setTimeout(rm, kind === 'err' ? 4800 : 3000); el.addEventListener('click', rm);
}
/* jalankan aksi async: cegah klik ganda, tampilkan spinner di tombol, tangkap error → toast */
async function run(fn, btn) {
  if (btn) { if (btn.dataset.busy) return; btn.dataset.busy = '1'; btn.classList.add('busy'); btn.disabled = true; }
  try { return await fn(); }
  catch (e) { console.error(e); toast((e && e.message) || 'Terjadi kesalahan', 'err'); }
  finally { if (btn) { delete btn.dataset.busy; btn.classList.remove('busy'); btn.disabled = false; } }
}

/* ---------- modal & drawer ---------- */
const S = { me: null, store: { store_name: 'Estore' }, products: [], cart: {}, wish: [], page: 'home', cat: '', q: '', sort: 'new', fav: false, coupon: null, method: 'QRIS' };
const lockSync = () => document.documentElement.classList.toggle('lock', !$('#modal').hidden || !$('#drawer').hidden);
const focusables = c => $$('a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])', c).filter(e => e.offsetParent !== null);

function overlay(ovId, boxId, name) {
  const o = { tk: 0, prev: null, onClose: null,
    get el() { return $(ovId); }, get box() { return $(boxId); }, get isOpen() { return !!this.el && !this.el.hidden; },
    open(html, opt = {}) {
      const el = this.el, box = this.box, was = !el.hidden;
      this.tk++; Motion.kill(box); Motion.kill($('.scrim', el));
      if (!was) this.prev = document.activeElement;
      if (name === 'modal') { box.className = 'dlg glass blur' + (opt.wide ? ' wide' : ''); box.setAttribute('aria-label', opt.label || 'Dialog'); }
      box.innerHTML = html; this.onClose = opt.onClose || null; el.hidden = false; lockSync();
      if (!was) (name === 'modal' ? Motion.modalIn : Motion.drawerIn)(box, $('.scrim', el)); else Motion.fade(box.querySelector('.db') || box);
      if (!opt.keepFocus) { const f = box.querySelector('[autofocus]') || focusables(box).find(x => !x.classList.contains('icon')) || box; f.focus && f.focus({ preventScroll: true }); }
    },
    set(html) { const b = this.box; if (b && this.isOpen) { const s = $('.db', b), top = s ? s.scrollTop : 0; b.innerHTML = html; const n = $('.db', b); if (n) n.scrollTop = top; } },
    close() {
      if (!this.isOpen) return; const tk = ++this.tk, el = this.el, box = this.box;
      (name === 'modal' ? Motion.modalOut : Motion.drawerOut)(box, $('.scrim', el), () => {
        if (tk !== this.tk) return;
        el.hidden = true; box.innerHTML = ''; lockSync();
        const cb = this.onClose; this.onClose = null; cb && cb();
        try { this.prev && this.prev.isConnected && this.prev.focus({ preventScroll: true }); } catch { /* diabaikan */ }
      });
    } };
  return o;
}
const Modal = overlay('#modal', '#dlg', 'modal');
const Drawer = overlay('#drawer', '#drw', 'drawer');
const dh = (title, extra = '') => `<div class="dh"><h3>${title}</h3><div class="row">${extra}<button class="btn ghost icon" data-a="mx" aria-label="Tutup">${ic('x')}</button></div></div>`;

/* ---------- aksi (delegasi klik) ---------- */
const act = { mx: () => Modal.close(), dx: () => Drawer.close() };
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-a]');
  if (b && act[b.dataset.a]) { if (b.tagName === 'A' && !b.hasAttribute('data-native')) e.preventDefault(); act[b.dataset.a](b, e); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (Modal.isOpen) { Modal.close(); e.preventDefault(); } else if (Drawer.isOpen) { Drawer.close(); e.preventDefault(); } return; }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[role=button][data-a]') && e.target === document.activeElement) { e.preventDefault(); e.target.click(); return; }
  if (e.key === 'Tab') { // fokus terkunci di overlay teratas
    const c = Modal.isOpen ? Modal.box : Drawer.isOpen ? Drawer.box : null; if (!c) return;
    const f = focusables(c); if (!f.length) return;
    const a = document.activeElement, first = f[0], lastEl = f[f.length - 1];
    if (!c.contains(a)) { first.focus(); e.preventDefault(); }
    else if (e.shiftKey && a === first) { lastEl.focus(); e.preventDefault(); }
    else if (!e.shiftKey && a === lastEl) { first.focus(); e.preventDefault(); }
  }
});

window.ES = { $, $$, esc, rp, fmtDate, val, debounce, emailOk, load, save, ic, ph, pic, hue, fld, area, sel, chk, tagStatus, skel, copy, toast, run, Modal, Drawer, dh, S, act, views: {}, ICONS };
})();
