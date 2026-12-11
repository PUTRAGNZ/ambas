/* Estore v3.1 — app.js: shell, routing, katalog, detail produk, keranjang, checkout, pesanan, bantuan. (Auth → auth.js, Admin → admin.js) */
(() => {
const { $, $$, esc, rp, fmtDate, val, debounce, load, save, ic, pic, ph, chk, tagStatus, skel, copy, toast, run, Modal, Drawer, dh, S, act, views } = ES;

const NAV = [['home', 'Beranda', 'home'], ['cats', 'Kategori', 'grid'], ['cart', 'Keranjang', 'bag'], ['orders', 'Pesanan', 'receipt'], ['help', 'Bantuan', 'help'], ['admin', 'Admin', 'shield']];
const PAGES = ['home', 'cats', 'orders', 'help', 'admin'];
const TITLES = { home: 'Beranda', cats: 'Kategori', orders: 'Pesanan', help: 'Bantuan', admin: 'Admin' };
const FAQ = [
  ['Berapa lama produk dikirim?', 'Otomatis (auto-delivery). Begitu pembayaran terkonfirmasi, tombol unduh dan lisensi langsung muncul di menu Pesanan. Pembayaran manual menunggu konfirmasi admin.'],
  ['Bagaimana cara mengunduh produk saya?', 'Buka menu Pesanan, pilih pesanan berstatus Lunas, lalu tekan Unduh. Tautan unduhan berlaku singkat; Anda bisa membuatnya lagi kapan saja.'],
  ['Metode pembayaran apa yang tersedia?', 'QRIS, e-wallet, dan Virtual Account (Tripay) atau transfer/QRIS manual, sesuai pengaturan toko. Pada mode manual, bayar sesuai nominal persis termasuk kode unik.'],
  ['Apakah ada update gratis?', 'Ya. Produk dengan auto-update memberi tahu Anda lewat email saat ada versi baru; unduh ulang gratis di menu Pesanan.'],
  ['Bagaimana memakai license key?', 'Lisensi dikirim ke email dan tampil di Pesanan. Satu lisensi bisa dipakai di jumlah perangkat yang tertera pada produk.'],
  ['Pesanan saya bermasalah, harus bagaimana?', 'Buat tiket di bawah halaman ini dengan menyertakan nomor pesanan. Kami membalas secepatnya.']
];
const st = () => S.store || {};
const prod = id => S.products.find(p => p.id === id);
const isAdmin = () => S.me && S.me.role === 'admin';
const urlOk = v => /^https?:\/\/\S+$/i.test(v || '');
const stockTag = p => p.stock === -1 ? '<span class="tag info">∞ Tak terbatas</span>' : p.stock === 0 ? '<span class="tag bad">Habis</span>' : p.stock <= 3 ? `<span class="tag warn">Sisa ${p.stock}</span>` : `<span class="tag">Stok ${p.stock}</span>`;
const pct = p => p.strike_price && p.strike_price > p.price ? Math.round((1 - p.price / p.strike_price) * 100) : 0;
const rate = p => p.rating ? `<span class="stars">★ ${p.rating}</span><span>(${p.rcount})</span>` : '';
const cats = () => { const m = {}; S.products.forEach(p => { m[p.category] = (m[p.category] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };

/* ====================== shell ====================== */
function applyBrand() {
  const s = st(), name = s.store_name || 'Estore';
  $('#brand').innerHTML = (s.store_logo_url && urlOk(s.store_logo_url) ? `<img class="logo" src="${esc(s.store_logo_url)}" alt="" data-n="${esc(name)}" data-c="logo">` : `<span class="logo">${esc(name[0].toUpperCase())}</span>`) + `<span>${esc(name)}</span>`;
  document.title = name + ' — ' + (TITLES[S.page] || 'Beranda');
}
function renderDock() {
  const items = NAV.filter(n => n[0] !== 'admin' || isAdmin());
  $('#dock').innerHTML = '<span class="ind"></span>' + items.map(([p, l, i]) =>
    `<button class="dk" data-a="nav" data-p="${p}" aria-label="${l}"${p === S.page ? ' aria-current="page"' : ''}><span class="ic">${ic(i)}${p === 'cart' ? '<span class="cnt" id="dcc" hidden></span>' : ''}</span><span>${l}</span></button>`).join('');
  updateBadges(); markNav(true);
}
function markNav(instant) {
  const d = $('#dock'); if (!d) return;
  $$('.dk', d).forEach(b => { const on = b.dataset.p === S.page; b.classList.toggle('on', on); on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
  Motion.navMove($('.ind', d), $('.dk.on', d), instant);
}
function updateBadges(bump) {
  const n = cartCount();
  ['#hcc', '#dcc'].forEach(s => { const e = $(s); if (e) { const was = e.textContent; e.textContent = n > 99 ? '99+' : n; e.hidden = !n; if (bump && n && was !== e.textContent) Motion.bump(e); } });
}
function updateHeader() {
  const m = S.me;
  $('#hprof').innerHTML = m ? `<span class="av">${esc((m.email || '?')[0].toUpperCase())}</span><span class="lb">Akun</span>` : `${ic('user')}<span class="lb">Masuk</span>`;
  $('#hprof').setAttribute('aria-label', m ? 'Akun ' + m.email : 'Masuk atau daftar');
}
function setNet(s) {
  const n = $('#net'); if (!n) return;
  n.className = 'net ' + (s === 'off' ? 'off' : s === 'wait' ? 'wait' : '');
  $('span', n).textContent = s === 'off' ? 'Offline' : s === 'wait' ? 'Menyambung' : 'Online';
  n.title = s === 'off' ? 'Tidak terhubung ke server' : 'Terhubung';
}

/* ====================== routing ====================== */
let rt = 0;
const pageFromHash = () => { const m = /^#\/([a-z]+)/.exec(location.hash); return m && PAGES.includes(m[1]) ? m[1] : 'home'; };
function go(p) { const h = '#/' + p; if (location.hash === h) route(); else location.hash = h; }
async function route() {
  const id = ++rt, page = pageFromHash(), v = $('#view');
  if (S.cleanup) { S.cleanup(); S.cleanup = null; }
  Motion.killTriggers();
  S.page = page; markNav(); document.title = (st().store_name || 'Estore') + ' — ' + TITLES[page];
  const ctx = { id, n: 0, latest: '', aft: null, pending: false,
    ok: () => id === rt,
    paint(html, after) {
      if (id !== rt) return; this.latest = html; this.aft = after;
      if (this.n === 0) { this.n = 1; this.pending = true; Motion.swap(v, () => (id === rt ? this.latest : null), () => { this.pending = false; if (id === rt) { this.aft && this.aft(v); Motion.page(v); } }); }
      else if (!this.pending) { v.innerHTML = html; after && after(v); Motion.page(v, true); }
    } };
  window.scrollTo(0, 0);
  try { await views[page](ctx); }
  catch (e) { console.error(e); ctx.paint(`<div class="empty glass" data-s>${ic('x')}<b>Gagal memuat halaman</b><p>${esc(e.message)}</p><button class="btn" data-a="retry">Coba lagi</button></div>`); }
}
act.retry = () => route();
act.nav = b => { const p = b.dataset.p; if (p === 'cart') openCart(); else go(p); };
function fatal(msg) {
  $('#view').innerHTML = `<div class="fatal glass blur">${ic('x')}<h2>Toko belum bisa dibuka</h2><p class="muted">${esc(msg)}</p><button class="btn mt" data-a="reload">Muat ulang</button></div>`;
  setNet('off');
}
act.reload = () => location.reload();

/* ====================== katalog ====================== */
function filtered() {
  const q = S.q.trim().toLowerCase();
  const l = S.products.filter(p => (!S.cat || p.category === S.cat) && (!S.fav || S.wish.includes(p.id)) && (!q || (p.name + ' ' + p.category + ' ' + (p.description || '') + ' ' + (p.compat || '')).toLowerCase().includes(q)));
  const by = { lo: (a, b) => a.price - b.price, hi: (a, b) => b.price - a.price, rate: (a, b) => (b.rating || 0) - (a.rating || 0) }[S.sort];
  return by ? l.sort(by) : l;
}
function pcard(p) {
  const w = S.wish.includes(p.id), d = pct(p);
  return `<article class="pc glass glow" data-a="pv" data-id="${p.id}" role="button" tabindex="0" aria-label="${esc(p.name)}, ${rp(p.price)}">
<span class="shine"></span>
<div class="pm">${pic(p)}<div class="pb">${p.badge ? `<span class="bdg">${esc(p.badge)}</span>` : ''}${d ? `<span class="bdg" style="background:var(--ok)">-${d}%</span>` : ''}</div>
<button class="hb ${w ? 'on' : ''}" data-a="wish" data-id="${p.id}" aria-label="Favorit" aria-pressed="${w}">${ic('heart')}</button></div>
<div class="pt"><span class="cat">${esc(p.category)}</span><h3>${esc(p.name)}</h3>
<div class="meta">${rate(p)}${p.version ? `<span>v${esc(p.version)}</span>` : ''}${stockTag(p)}</div>
<div class="pf"><div class="pr"><b>${rp(p.price)}</b>${p.strike_price > p.price ? `<s>${rp(p.strike_price)}</s>` : ''}</div>
<button class="btn sm" data-a="add" data-id="${p.id}" ${p.stock === 0 ? 'disabled' : ''} aria-label="Tambah ${esc(p.name)} ke keranjang">${ic('plus')}<span class="lb">Keranjang</span></button></div></div></article>`;
}
const chipsHTML = () => `<button class="chip ${!S.cat && !S.fav ? 'on' : ''}" data-a="setcat" data-c="">Semua</button>` +
  cats().map(([c, n]) => `<button class="chip ${S.cat === c && !S.fav ? 'on' : ''}" data-a="setcat" data-c="${esc(c)}">${esc(c)} <span class="dim">${n}</span></button>`).join('') +
  `<button class="chip ${S.fav ? 'on' : ''}" data-a="favs">${ic('heart')} Favorit <span class="dim">${S.wish.filter(id => prod(id)).length}</span></button>`;
function updateGrid() {
  const g = $('#grid'); if (!g) return; const l = filtered();
  $('#chips').innerHTML = chipsHTML(); $('#cnt').textContent = l.length + ' produk';
  g.innerHTML = l.length ? l.map(pcard).join('') : `<div class="empty" style="grid-column:1/-1">${ic('search')}<b>Tidak ada produk</b><p>${S.q ? 'Coba kata kunci lain.' : S.fav ? 'Belum ada favorit — tekan ikon hati pada produk.' : 'Belum ada produk di kategori ini.'}</p>${S.q || S.cat || S.fav ? '<button class="btn ghost" data-a="reset">Reset filter</button>' : ''}</div>`;
  Motion.grid(g);
}
const footHTML = () => `<footer class="foot" data-rv><span>© ${new Date().getFullYear()} ${esc(st().store_name || 'Estore')}</span><span class="row fw" style="gap:16px"><button data-a="terms">Syarat & Ketentuan</button>${st().whatsapp_url ? `<a href="${esc(st().whatsapp_url)}" target="_blank" rel="noopener" data-native>WhatsApp</a>` : ''}${st().discord_invite_url ? `<a href="${esc(st().discord_invite_url)}" target="_blank" rel="noopener" data-native>Discord</a>` : ''}</span></footer>`;

views.home = ctx => {
  const s = st(), latest = S.products.slice(0, 6);
  ctx.paint(`${s.maintenance_mode ? `<div class="ann bad" data-s>${ic('lock')}<span>Toko sedang dalam pemeliharaan — pembelian dinonaktifkan sementara.</span></div>` : ''}
${s.banner_text ? `<div class="ann" data-s>${ic('sparkle')}<span>${esc(s.banner_text)}</span></div>` : ''}
<section class="hero glass blur" data-s><span class="eyebrow">${ic('bolt')} ${esc(s.tagline || 'Produk digital premium, terkirim instan.')}</span>
<h1>${esc(s.store_name || 'Estore')}</h1><p>Plugin, resource pack, skript, dan aset digital pilihan. Bayar sekali, unduh langsung, update gratis.</p>
<div class="row fw"><button class="btn lg" data-a="tocat">${ic('grid')} Jelajahi katalog</button><button class="btn ghost lg" data-a="nav" data-p="help">Cara belanja</button></div>
<div class="trust"><span>${ic('bolt')} Auto-delivery</span><span>${ic('key')} Lisensi otomatis</span><span>${ic('refresh')} Update gratis</span><span>${ic('shield')} Pembayaran aman</span></div></section>
${latest.length ? `<div class="sec" data-s><h2>Rilisan terbaru</h2></div><div class="strip" data-s>${latest.map(p => `<button class="mini glass glow" data-a="pv" data-id="${p.id}">${pic(p)}<span class="grow"><b>${esc(p.name)}</b><span class="small muted">${rp(p.price)}${p.version ? ' · v' + esc(p.version) : ''}</span></span></button>`).join('')}</div>` : ''}
<div class="sec" id="catalog" data-s><h2>Katalog</h2><span class="muted small" id="cnt"></span></div>
<div class="chips" id="chips" data-s></div>
<div class="tools" data-s><label class="sr" for="sort">Urutkan</label><select class="inp" id="sort"><option value="new">Terbaru</option><option value="lo">Termurah</option><option value="hi">Termahal</option><option value="rate">Rating tertinggi</option></select></div>
<div class="grid" id="grid"></div>${footHTML()}`, () => {
    $('#sort').value = S.sort; updateGrid();
    if (S.scrollTo) { const t = $('#' + S.scrollTo); S.scrollTo = null; setTimeout(() => t && t.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120); }
  });
};
act.tocat = () => $('#catalog') && $('#catalog').scrollIntoView({ behavior: 'smooth', block: 'start' });
act.setcat = b => { S.cat = b.dataset.c; S.fav = false; if (S.page === 'home') updateGrid(); else { S.scrollTo = 'catalog'; go('home'); } };
act.favs = () => { S.fav = !S.fav; S.cat = ''; if (S.page === 'home') updateGrid(); else { S.scrollTo = 'catalog'; go('home'); } };
act.reset = () => { S.q = ''; S.cat = ''; S.fav = false; $('#q').value = ''; updateGrid(); };
document.addEventListener('change', e => { if (e.target.id === 'sort') { S.sort = e.target.value; updateGrid(); } if (e.target.id === 'cag') S.agree = e.target.checked; });

views.cats = ctx => {
  const c = cats(), n = S.wish.filter(id => prod(id)).length;
  ctx.paint(`<div class="pg"><h1 data-s>Kategori</h1><p class="sub" data-s>Pilih kategori untuk menyaring katalog.</p>
<div class="tiles" data-s><button class="tile glass glow" data-a="setcat" data-c=""><span class="av">${ic('grid')}</span><b>Semua produk</b><span class="small muted">${S.products.length} produk</span></button>
${c.map(([k, v]) => `<button class="tile glass glow" data-a="setcat" data-c="${esc(k)}"><span class="av">${esc(k[0].toUpperCase())}</span><b>${esc(k)}</b><span class="small muted">${v} produk</span></button>`).join('')}
<button class="tile glass glow" data-a="favs"><span class="av">${ic('heart')}</span><b>Favorit</b><span class="small muted">${n} produk</span></button></div></div>${footHTML()}`);
};

/* ====================== pencarian header ====================== */
function suggest() {
  const q = S.q.trim().toLowerCase(), box = $('#sg'); if (!q) { box.hidden = true; return; }
  const l = S.products.filter(p => (p.name + ' ' + p.category).toLowerCase().includes(q)).slice(0, 5);
  box.innerHTML = l.length ? l.map(p => `<button data-a="pv" data-id="${p.id}"><span style="width:40px;height:40px;border-radius:10px;overflow:hidden;flex:none">${pic(p, 'thumb')}</span><span class="t">${esc(p.name)}</span><b class="small">${rp(p.price)}</b></button>`).join('') : '<p class="small muted" style="padding:10px">Tidak ada hasil</p>';
  box.hidden = false;
}
function bindShell() {
  const q = $('#q');
  q.addEventListener('input', debounce(() => { S.q = q.value; suggest(); if (S.page === 'home') updateGrid(); }, 110));
  q.addEventListener('focus', () => { if (q.value.trim()) suggest(); });
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { $('#sg').hidden = true; S.q = q.value; if (S.page === 'home') { updateGrid(); act.tocat(); } else { S.scrollTo = 'catalog'; go('home'); } q.blur(); } if (e.key === 'Escape') { $('#sg').hidden = true; q.blur(); } });
  document.addEventListener('click', e => { if (!e.target.closest('.srch')) $('#sg').hidden = true; });
  document.addEventListener('click', e => { if (e.target.closest('#sg [data-a]')) $('#sg').hidden = true; });
  document.addEventListener('keydown', e => { if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && !Modal.isOpen) { e.preventDefault(); q.focus(); } });
  API.bus.addEventListener('net', e => setNet(e.detail));
  if (window.ResizeObserver) new ResizeObserver(() => markNav(true)).observe($('#dock')); else window.addEventListener('resize', () => markNav(true));
}

/* ====================== favorit ====================== */
act.wish = b => {
  const id = b.dataset.id, i = S.wish.indexOf(id); i < 0 ? S.wish.push(id) : S.wish.splice(i, 1); save('estore.wish', S.wish);
  const on = i < 0; $$(`[data-a="wish"][data-id="${id}"]`).forEach(h => { h.classList.toggle('on', on); h.setAttribute('aria-pressed', on); Motion.bump(h); });
  if (S.page === 'home') { $('#chips').innerHTML = chipsHTML(); if (S.fav) updateGrid(); }
  toast(on ? 'Ditambahkan ke favorit' : 'Dihapus dari favorit');
};

/* ====================== detail produk ====================== */
function openProduct(id) {
  const p = prod(id); if (!p) return; S.pq = 1;
  const gal = [p.image_url, ...(p.gallery || [])].filter(Boolean), d = pct(p), w = S.wish.includes(id);
  Modal.open(`<div class="dh"><h3>Detail produk</h3><button class="btn ghost icon" data-a="mx" aria-label="Tutup">${ic('x')}</button></div>
<div class="db"><div class="pvx">
<div><div class="pvm" id="pvm">${pic(p, '', true)}</div>${gal.length > 1 ? `<div class="pvt">${gal.map((g, i) => `<button class="${i ? '' : 'on'}" data-a="pth" data-src="${esc(g)}" aria-label="Foto ${i + 1}"><img src="${esc(g)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}</div>
<div class="pvi"><div class="row fw"><span class="tag info">${esc(p.category)}</span>${p.badge ? `<span class="bdg">${esc(p.badge)}</span>` : ''}${stockTag(p)}</div>
<h2>${esc(p.name)}</h2><div class="meta" id="pvs">${rate(p)}</div>
<div class="price"><b>${rp(p.price)}</b>${p.strike_price > p.price ? `<s class="old">${rp(p.strike_price)}</s><span class="disc">-${d}%</span>` : ''}</div>
<div class="facts">${p.version ? `<span class="tag">v${esc(p.version)}</span>` : ''}${p.compat ? `<span class="tag">${esc(p.compat)}</span>` : ''}${p.has_license ? `<span class="tag info">${ic('key')} Lisensi</span>` : ''}<span class="tag ok">${ic('bolt')} Auto-delivery</span>${p.auto_update ? '<span class="tag">Update gratis</span>' : ''}</div>
${p.description ? `<p class="muted" style="white-space:pre-wrap">${esc(p.description)}</p>` : ''}
${p.changelog ? `<details class="acc"><summary>Changelog ${ic('chev')}</summary><p>${esc(p.changelog)}</p></details>` : ''}
<div class="row fw mt"><div class="qty"><button data-a="pq" data-d="-1" aria-label="Kurangi">${ic('minus')}</button><b id="pqv">1</b><button data-a="pq" data-d="1" aria-label="Tambah">${ic('plus')}</button></div>
<button class="btn grow" data-a="padd" data-id="${id}" ${p.stock === 0 ? 'disabled' : ''}>${ic('bag')} Tambah ke keranjang</button>
<button class="btn ghost icon hb2 ${w ? 'on' : ''}" data-a="wish" data-id="${id}" aria-label="Favorit" style="width:44px">${ic('heart')}</button></div>
<button class="btn ghost block mt" data-a="pbuy" data-id="${id}" ${p.stock === 0 ? 'disabled' : ''}>${ic('bolt')} Beli sekarang</button></div>
<div class="pvr"><h3 style="margin-bottom:6px">Ulasan pembeli</h3><div id="pvrl">${skel(1)}</div></div></div></div>`, { wide: true, label: p.name });
  API.reviews(id).then(r => {
    const box = $('#pvrl'); if (!box || !Modal.isOpen) return;
    box.innerHTML = r.length ? r.map(x => `<div class="rv"><div class="row sp"><span class="stars">${'★'.repeat(x.rating)}${'☆'.repeat(5 - x.rating)}</span><span class="small dim">${esc(x.email || 'Pembeli')} · ${fmtDate(x.created_at)}</span></div>${x.comment ? `<p class="small muted" style="margin-top:4px">${esc(x.comment)}</p>` : ''}</div>`).join('') : '<p class="small muted">Belum ada ulasan.</p>';
  }).catch(() => { const b = $('#pvrl'); if (b) b.innerHTML = '<p class="small muted">Ulasan tidak dapat dimuat.</p>'; });
}
act.pv = b => openProduct(b.dataset.id);
act.pth = b => { $$('.pvt button').forEach(x => x.classList.toggle('on', x === b)); const m = $('#pvm'); m.innerHTML = `<img src="${esc(b.dataset.src)}" alt="" data-n="foto" data-c="">`; Motion.fade(m.firstChild); };
act.pq = b => { const p = prod($('.pvx') ? $('[data-a=padd]').dataset.id : ''); const max = !p ? 99 : p.stock === -1 ? 99 : Math.max(1, p.stock); S.pq = Math.max(1, Math.min(max, S.pq + +b.dataset.d)); $('#pqv').textContent = S.pq; };
act.padd = b => { addCart(b.dataset.id, S.pq); Modal.close(); };
act.pbuy = b => { addCart(b.dataset.id, S.pq, true); Modal.close(); setTimeout(openCart, 260); };

/* ====================== keranjang ====================== */
const cartLines = () => Object.entries(S.cart).map(([id, q]) => ({ p: prod(id), q })).filter(x => x.p && x.q > 0);
const cartCount = () => cartLines().reduce((n, x) => n + x.q, 0);
const pruneCart = () => { Object.keys(S.cart).forEach(id => { if (!prod(id)) delete S.cart[id]; }); save('estore.cart', S.cart); };
function addCart(id, n = 1, silent) {
  const p = prod(id); if (!p) return;
  if (p.stock === 0) return toast('Stok habis', 'err');
  const max = p.stock === -1 ? 99 : Math.min(99, p.stock);
  let q = (S.cart[id] || 0) + n; if (q > max) { q = max; toast('Maksimal ' + max + ' untuk produk ini'); }
  q <= 0 ? delete S.cart[id] : (S.cart[id] = q);
  save('estore.cart', S.cart); updateBadges(true);
  if (!silent && n > 0) toast(p.name + ' masuk keranjang', 'ok');
  if (Drawer.isOpen) renderCart(); revalCoupon();
}
const sub = () => cartLines().reduce((n, x) => n + x.p.price * x.q, 0);
const payMode = () => st().payment_mode || 'manual';
function cartHTML() {
  const L = cartLines(), s = sub(), d = S.coupon ? Math.min(S.coupon.discount, s) : 0, off = st().maintenance_mode || st().payments_enabled === false;
  const body = L.length ? L.map(({ p, q }) => `<div class="ci soft">${pic(p, '')}<div><b>${esc(p.name)}</b><small class="dim">${rp(p.price)} · ${p.stock === -1 ? 'tak terbatas' : 'stok ' + p.stock}</small></div>
<div class="col" style="align-items:flex-end;gap:4px"><div class="qty"><button data-a="cdec" data-id="${p.id}" aria-label="Kurangi">${ic('minus')}</button><b>${q}</b><button data-a="cinc" data-id="${p.id}" aria-label="Tambah">${ic('plus')}</button></div><button class="link" data-a="cdel" data-id="${p.id}">Hapus</button></div></div>`).join('')
    : `<div class="empty">${ic('bag')}<b>Keranjang kosong</b><p>Tambahkan produk dari katalog.</p><button class="btn" data-a="cshop">Lihat katalog</button></div>`;
  const methods = payMode() === 'tripay' && L.length ? `<div class="k mt">Metode pembayaran</div><div class="po">${[['QRIS', 'QRIS'], ['BRIVA', 'BRI VA'], ['MANDIRIVA', 'Mandiri VA'], ['BNIVA', 'BNI VA'], ['BCAVA', 'BCA VA'], ['OVO', 'OVO']].map(([m, l]) => `<button class="chip ${S.method === m ? 'on' : ''}" data-a="meth" data-m="${m}">${l}</button>`).join('')}</div>` : '';
  const guest = !S.me && L.length ? `<div class="gst soft"><b>Checkout tanpa ribet</b><p class="small muted" style="margin:4px 0 10px">Masukkan email — kami kirim kode verifikasi 6 digit. Tanpa membuat password.</p><label class="sr" for="cg_e">Email</label><input class="inp" id="cg_e" type="email" inputmode="email" autocomplete="email" placeholder="email@anda.com"><button class="btn block mt" data-a="guest">${ic('mail')} Lanjut sebagai tamu</button><div class="or">atau</div><button class="btn ghost block" data-a="login">Masuk / Daftar</button></div>` : '';
  const foot = L.length ? `<div class="df col"><div class="tot"><div><span class="muted">Subtotal</span><span>${rp(s)}</span></div>${d ? `<div><span class="muted">Diskon ${esc(S.coupon.code)}</span><span style="color:var(--ok)">-${rp(d)}</span></div>` : ''}${payMode() !== 'tripay' ? '<div><span class="muted small">Kode unik ditambahkan saat pembayaran</span><span></span></div>' : ''}<div class="g"><span>Total</span><span>${rp(s - d)}</span></div></div>
${S.me ? `${chk('cag', 'Saya setuju dengan <a href="#" data-a="terms">Syarat & Ketentuan</a>', S.agree)}<button class="btn lg block" data-a="pay" ${off ? 'disabled' : ''}>${off ? 'Pembayaran dinonaktifkan' : `${ic('lock')} Bayar ${rp(s - d)}`}</button>` : '<button class="btn lg block" data-a="guestfocus">Isi email untuk lanjut</button>'}</div>` : '';
  return `${dh('Keranjang', L.length ? `<span class="tag">${cartCount()} item</span>` : '')}<div class="db">${body}${L.length ? `<div class="cpn"><label class="sr" for="cp_c">Kode promo</label><input class="inp" id="cp_c" placeholder="Kode promo" value="${S.coupon ? esc(S.coupon.code) : ''}" ${S.coupon ? 'disabled' : ''} autocapitalize="characters"><button class="btn ghost" data-a="${S.coupon ? 'cprm' : 'cpap'}">${S.coupon ? 'Hapus' : 'Terapkan'}</button></div>` : ''}${methods}${guest}</div>${foot}`;
}
function openCart() { Drawer.open(cartHTML(), { label: 'Keranjang', keepFocus: false }); }
function renderCart() { Drawer.set(cartHTML()); }
let rvT;
function revalCoupon() {
  if (!S.coupon) return; clearTimeout(rvT);
  rvT = setTimeout(async () => {
    const L = cartLines(); if (!L.length) { S.coupon = null; return renderCart(); }
    try { const r = await API.couponCheck(S.coupon.code, L.map(x => ({ id: x.p.id, qty: x.q }))); S.coupon = { code: r.code, discount: r.discount }; }
    catch (e) { S.coupon = null; toast(e.message, 'err'); }
    if (Drawer.isOpen) renderCart();
  }, 350);
}
act.cinc = b => addCart(b.dataset.id, 1, true);
act.cdec = b => addCart(b.dataset.id, -1, true);
act.cdel = b => { delete S.cart[b.dataset.id]; save('estore.cart', S.cart); updateBadges(); renderCart(); revalCoupon(); };
act.cshop = () => { Drawer.close(); go('home'); };
act.hcart = openCart;
act.meth = b => { S.method = b.dataset.m; renderCart(); };
act.cpap = b => run(async () => {
  const c = val('cp_c').trim(); if (!c) throw new Error('Masukkan kode promo');
  const r = await API.couponCheck(c, cartLines().map(x => ({ id: x.p.id, qty: x.q })));
  S.coupon = { code: r.code, discount: r.discount }; renderCart(); toast('Kode promo dipakai — hemat ' + rp(r.discount), 'ok');
}, b);
act.cprm = () => { S.coupon = null; renderCart(); };
act.terms = () => Modal.open(`${dh('Syarat & Ketentuan')}<div class="db"><p class="muted" style="white-space:pre-wrap">${esc(st().terms_text || 'Produk digital bersifat final: tidak ada refund setelah file/lisensi dikirim.')}</p></div>`, { label: 'Syarat dan Ketentuan' });
act.guest = b => {
  const e = val('cg_e').trim(); if (!ES.emailOk(e)) { Motion.shake($('#cg_e')); return toast('Masukkan email yang valid', 'err'); }
  ES.openAuth({ mode: 'guest', email: e, cb: () => { if (Drawer.isOpen) renderCart(); } });
};
act.guestfocus = () => { const e = $('#cg_e'); if (e) { e.scrollIntoView({ block: 'center', behavior: 'smooth' }); e.focus({ preventScroll: true }); Motion.shake(e); } };
act.login = () => ES.openAuth({ cb: () => { if (Drawer.isOpen) renderCart(); } });
act.pay = b => run(async () => {
  if (!S.agree) throw new Error('Setujui Syarat & Ketentuan terlebih dulu');
  const L = cartLines(); if (!L.length) throw new Error('Keranjang kosong');
  const { order } = await API.checkout({ items: L.map(x => ({ id: x.p.id, qty: x.q })), coupon: S.coupon ? S.coupon.code : '', agree: true, method: S.method });
  S.cart = {}; S.coupon = null; save('estore.cart', S.cart); updateBadges(); Drawer.close(); openPay(order);
}, b);

/* ====================== pembayaran ====================== */
let payT = 0, pollT = 0;
const stopPay = () => { clearInterval(payT); clearInterval(pollT); payT = pollT = 0; };
function payHTML(o) {
  const s = st(), tri = o.payment_mode === 'tripay';
  return `${dh('Pembayaran')}<div class="db"><div class="center"><span class="muted small">Pesanan ${esc(o.reference)}</span><div style="font-size:30px;font-weight:700;letter-spacing:-.03em;margin:4px 0">${rp(o.total_amount)}</div>
<button class="link" data-a="cpy" data-t="${o.total_amount}">${ic('copy')} Salin nominal</button>${o.unique_code ? `<p class="small muted">Termasuk kode unik ${o.unique_code} — bayar persis sesuai nominal.</p>` : ''}
<div class="tag warn mt" style="height:28px">${ic('clock')} Bayar dalam <b id="pcd">--:--</b></div></div>
${tri && urlOk(o.payment_url) ? `<a class="btn lg block mt2" href="${esc(o.payment_url)}" target="_blank" rel="noopener" data-native>${ic('ext')} Buka halaman pembayaran</a>` : ''}
${!tri && s.manual_qris_url && urlOk(s.manual_qris_url) ? `<div class="mt2 center"><img src="${esc(s.manual_qris_url)}" alt="QRIS pembayaran" style="max-width:240px;width:100%;margin:auto;border-radius:16px;background:#fff;padding:8px"></div>` : ''}
${!tri && s.manual_bank_info ? `<div class="soft mt" style="padding:14px;white-space:pre-wrap;font-size:14px">${esc(s.manual_bank_info)}</div>` : ''}
${!tri ? `<label class="fld mt2" for="pf_n"><span>Catatan pembayaran (opsional)</span><input class="inp" id="pf_n" placeholder="Nama pengirim / bank"></label><button class="btn ghost block" data-a="proof" data-id="${o.id}">Saya sudah membayar</button>` : ''}
<p class="small muted center mt">Status diperbarui otomatis. Anda bisa menutup jendela ini — produk tetap muncul di menu Pesanan setelah lunas.</p></div>`;
}
function paidHTML(o, lic) {
  return `${dh('Pembayaran berhasil')}<div class="db center"><div class="authx" style="background:rgba(74,222,128,.15);border-color:rgba(74,222,128,.4)">${ic('check')}</div><h3>Terima kasih!</h3><p class="muted small">Pesanan ${esc(o.reference)} lunas. Produk siap diunduh.</p>
<div class="col mt" style="text-align:left">${o.items.map(i => `<div class="it" style="border:0;padding:4px 0"><span>${esc(i.name)} ×${i.qty}</span><button class="btn sm" data-a="dl" data-o="${o.id}" data-p="${i.id}">${ic('download')} Unduh</button></div>`).join('')}
${(lic || []).filter(l => l.order_id === o.id).map(l => `<div class="lic soft">${ic('key')}<code>${esc(l.license_key)}</code><button class="btn sm ghost icon" data-a="cpy" data-t="${esc(l.license_key)}" aria-label="Salin lisensi">${ic('copy')}</button></div>`).join('')}</div>
<button class="btn ghost block mt2" data-a="toorders">Lihat semua pesanan</button></div>`;
}
function openPay(o) {
  stopPay(); Modal.open(payHTML(o), { label: 'Pembayaran', onClose: stopPay });
  const exp = o.expires_at ? new Date(o.expires_at).getTime() : 0;
  const tick = () => { const e = $('#pcd'); if (!e) return; const m = Math.max(0, exp - Date.now()); e.textContent = exp ? String(Math.floor(m / 6e4)).padStart(2, '0') + ':' + String(Math.floor(m % 6e4 / 1e3)).padStart(2, '0') : '--:--'; };
  tick(); payT = setInterval(tick, 1000);
  pollT = setInterval(async () => {
    try {
      const d = await API.my(), x = d.orders.find(z => z.id === o.id); S.my = d; if (!x || !Modal.isOpen) return;
      if (x.status === 'PAID') { stopPay(); Modal.set(paidHTML(x, d.licenses)); toast('Pembayaran diterima — produk siap diunduh', 'ok'); if (S.page === 'orders') route(); }
      else if (x.status === 'EXPIRED') { stopPay(); Modal.set(`${dh('Pesanan kedaluwarsa')}<div class="db center"><div class="empty">${ic('clock')}<b>Waktu pembayaran habis</b><p>Silakan buat pesanan baru.</p><button class="btn" data-a="mx">Tutup</button></div></div>`); }
    } catch { /* jaringan putus: coba lagi di putaran berikutnya */ }
  }, 5000);
}
act.opay = b => { const o = (S.my?.orders || []).find(x => x.id === b.dataset.id); if (o) openPay(o); };
act.proof = b => run(async () => { await API.proof(b.dataset.id, val('pf_n')); toast('Terkirim — admin akan memeriksa pembayaran Anda', 'ok'); }, b);
act.cpy = b => copy(b.dataset.t);
act.toorders = () => { Modal.close(); go('orders'); };
act.dl = b => run(async () => {
  const url = await API.downloadUrl(b.dataset.o, b.dataset.p);
  if (/\/storage\/v1\//.test(url)) location.href = url; else { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); }
}, b);

/* ====================== pesanan & auto-delivery ====================== */
const loginWall = (icn, t, p) => `<div class="empty glass" data-s>${ic(icn)}<b>${t}</b><p>${p}</p><button class="btn" data-a="login">${ic('user')} Masuk / Daftar</button></div>`;
function ordersHTML(d) {
  const f = S.of || '', os = d.orders.filter(o => !f || o.status === f), L = d.licenses;
  const chips = [['', 'Semua'], ['PAID', 'Lunas'], ['PENDING', 'Menunggu'], ['EXPIRED', 'Kedaluwarsa']].map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-a="ofl" data-f="${k}">${l}</button>`).join('');
  const card = o => {
    const step = o.status === 'PAID' ? 3 : o.status === 'PENDING' ? 1 : 0, lic = L.filter(l => l.order_id === o.id);
    return `<article class="oc glass" data-s><div class="row sp fw"><div><b>${esc(o.reference)}</b><div class="small dim">${fmtDate(o.created_at)}</div></div>${tagStatus(o.status)}</div>
<div class="steps ${o.status === 'EXPIRED' ? 'bad' : ''}"><div class="on">Dibuat</div><div class="${step >= 2 || o.status === 'EXPIRED' ? 'on' : ''}">${o.status === 'EXPIRED' ? 'Kedaluwarsa' : 'Dibayar'}</div><div class="${step >= 3 ? 'on' : ''}">Terkirim</div></div>
${o.items.map(i => `<div class="it"><span>${esc(i.name)} <span class="dim">×${i.qty}</span></span><span class="row">${o.status === 'PAID' ? `<button class="btn sm" data-a="dl" data-o="${o.id}" data-p="${i.id}">${ic('download')} Unduh</button><button class="btn sm ghost" data-a="rvw" data-o="${o.id}" data-p="${i.id}" data-n="${esc(i.name)}">${ic('star')} Ulas</button>` : `<b class="small">${rp(i.price * i.qty)}</b>`}</span></div>`).join('')}
${lic.map(l => { const nm = (o.items.find(i => i.id === l.product_id) || {}).name || 'Lisensi'; return `<div class="lic soft">${ic('key')}<span class="small muted">${esc(nm)}</span><code>${esc(l.license_key)}</code><button class="btn sm ghost icon" data-a="cpy" data-t="${esc(l.license_key)}" aria-label="Salin">${ic('copy')}</button><span class="tag ${l.is_revoked ? 'bad' : ''}">${l.is_revoked ? 'Dicabut' : (l.bound_devices || []).length + '/' + l.max_devices + ' perangkat'}</span></div>`; }).join('')}
<div class="row sp fw mt"><span class="muted small">Total</span><b>${rp(o.total_amount)}</b></div>
${o.status === 'PENDING' ? `<button class="btn block mt" data-a="opay" data-id="${o.id}">Lihat pembayaran</button>${o.proof_note ? `<p class="small muted mt">${esc(o.proof_note)}</p>` : ''}` : ''}</article>`;
  };
  return `<div class="pg"><h1 data-s>Pesanan & Auto-Delivery</h1><p class="sub" data-s>Unduh produk, lisensi, dan riwayat pembelian Anda.</p><div class="chips" data-s>${chips}</div>
${os.length ? os.map(card).join('') : `<div class="empty glass" data-s>${ic('receipt')}<b>${d.orders.length ? 'Tidak ada pesanan pada filter ini' : 'Belum ada pesanan'}</b><p>${d.orders.length ? '' : 'Pesanan Anda akan muncul di sini.'}</p>${d.orders.length ? '' : '<button class="btn" data-a="cshop">Mulai belanja</button>'}</div>`}</div>`;
}
views.orders = async ctx => {
  if (!S.me) return ctx.paint(loginWall('receipt', 'Masuk untuk melihat pesanan', 'Riwayat pesanan dan unduhan tersimpan di akun Anda.'));
  ctx.paint(`<div class="pg"><h1 data-s>Pesanan & Auto-Delivery</h1>${skel(3)}</div>`);
  const d = await API.my(); S.my = d; ctx.paint(ordersHTML(d));
  if (d.orders.some(o => o.status === 'PENDING')) {
    const t = setInterval(async () => { try { const n = await API.my(); if (JSON.stringify(n.orders.map(o => o.status)) !== JSON.stringify(S.my.orders.map(o => o.status))) { S.my = n; if (ctx.ok()) ctx.paint(ordersHTML(n)); } } catch { /* abaikan */ } }, 8000);
    S.cleanup = () => clearInterval(t);
  }
};
act.ofl = b => { S.of = b.dataset.f; if (S.my) { const v = $('#view'); v.innerHTML = ordersHTML(S.my); Motion.page(v, true); } };
act.rvw = b => {
  S.rv = { o: b.dataset.o, p: b.dataset.p, r: 5 };
  Modal.open(`${dh('Beri ulasan')}<div class="db"><p class="muted small">${esc(b.dataset.n)}</p><div class="row mt mb" id="rvs">${[1, 2, 3, 4, 5].map(n => `<button class="btn ghost icon rs" data-a="rvr" data-r="${n}" aria-label="${n} bintang" style="color:#fbbf24">${ic('star')}</button>`).join('')}</div>
<label class="fld" for="rv_c"><span>Komentar (opsional)</span><textarea class="inp" id="rv_c" maxlength="500"></textarea></label><button class="btn block" data-a="rvsend">Kirim ulasan</button></div>`, { label: 'Ulasan' });
  paintStars();
};
const paintStars = () => $$('.rs').forEach((e, i) => { e.querySelector('svg').style.fill = i < S.rv.r ? 'currentColor' : 'none'; });
act.rvr = b => { S.rv.r = +b.dataset.r; paintStars(); };
act.rvsend = b => run(async () => { await API.addReview({ order_id: S.rv.o, product_id: S.rv.p, rating: S.rv.r, comment: val('rv_c') }); Modal.close(); toast('Terima kasih atas ulasan Anda!', 'ok'); loadCatalog(); }, b);

/* ====================== bantuan & tiket ====================== */
const ticketHTML = t => {
  const m = (t.ticket_messages || []).slice().sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  return `<article class="tkc glass" data-s><div class="row sp fw"><b>${esc(t.subject)}</b>${tagStatus(t.status)}</div><small class="dim">${fmtDate(t.created_at)}</small>
${m.map(x => `<div class="msg ${x.sender_role === 'buyer' ? 'me' : ''}"><small>${x.sender_role === 'admin' ? 'Admin' : 'Anda'} · ${fmtDate(x.created_at)}</small>${esc(x.body)}</div>`).join('')}
${t.status !== 'CLOSED' ? `<div class="row mt"><label class="sr" for="tr_${t.id}">Balas</label><input class="inp grow" id="tr_${t.id}" placeholder="Tulis balasan…" maxlength="2000"><button class="btn" data-a="trp" data-id="${t.id}" aria-label="Kirim">${ic('chat')}</button></div><button class="link mt" data-a="tcl" data-id="${t.id}">Tutup tiket</button>` : ''}</article>`;
};
views.help = async ctx => {
  const s = st(), top = `<div class="pg"><h1 data-s>Bantuan</h1><p class="sub" data-s>Jawaban cepat, panduan belanja, dan tiket dukungan.</p>
<div class="steps3" data-s><div class="glass"><b>1</b><h4>Pilih produk</h4><p class="small muted">Telusuri katalog, tambahkan ke keranjang.</p></div><div class="glass"><b>2</b><h4>Bayar</h4><p class="small muted">QRIS / e-wallet / VA / transfer. Kode promo opsional.</p></div><div class="glass"><b>3</b><h4>Terima otomatis</h4><p class="small muted">Unduh & lisensi langsung muncul di Pesanan.</p></div></div>
<div class="sec" data-s><h2>Pertanyaan umum</h2></div><div data-s>${FAQ.map(([q, a], i) => `<div class="faq" id="fq${i}"><button data-a="faq" data-i="${i}" aria-expanded="false">${q}${ic('chev')}</button><div><p>${a}</p></div></div>`).join('')}</div>
${s.whatsapp_url || s.discord_invite_url ? `<div class="row fw mt" data-s>${s.whatsapp_url ? `<a class="btn ghost" href="${esc(s.whatsapp_url)}" target="_blank" rel="noopener" data-native>${ic('chat')} WhatsApp</a>` : ''}${s.discord_invite_url ? `<a class="btn ghost" href="${esc(s.discord_invite_url)}" target="_blank" rel="noopener" data-native>${ic('chat')} Discord</a>` : ''}</div>` : ''}
<div class="sec" data-s><h2>Tiket bantuan</h2></div>`;
  if (!S.me) return ctx.paint(top + loginWall('chat', 'Masuk untuk membuat tiket', 'Tiket dan balasan admin tersimpan di akun Anda.') + '</div>' + footHTML());
  ctx.paint(top + skel(1) + '</div>');
  const T = await API.tickets(); S.tk = T;
  ctx.paint(top + `<div class="glass tkc" data-s><h4 style="margin-bottom:10px">Buat tiket baru</h4><label class="fld" for="tk_s"><span>Subjek</span><input class="inp" id="tk_s" maxlength="120" placeholder="Contoh: Pesanan INV-XXXX belum terkirim"></label><label class="fld" for="tk_b"><span>Pesan</span><textarea class="inp" id="tk_b" maxlength="2000" rows="4"></textarea></label><button class="btn block" data-a="tnew">Kirim tiket</button></div>${T.map(ticketHTML).join('')}</div>` + footHTML());
};
act.faq = b => {
  const box = b.parentElement, p = b.nextElementSibling, open = !box.classList.contains('open');
  box.classList.toggle('open', open); b.setAttribute('aria-expanded', open); Motion.expand(p, open);
};
const reloadHelp = () => { if (S.page === 'help') route(); };
act.tnew = b => run(async () => { await API.newTicket(val('tk_s'), val('tk_b')); toast('Tiket terkirim', 'ok'); reloadHelp(); }, b);
act.trp = b => run(async () => { await API.ticketReply(b.dataset.id, val('tr_' + b.dataset.id)); reloadHelp(); }, b);
act.tcl = b => run(async () => { await API.ticketClose(b.dataset.id); toast('Tiket ditutup'); reloadHelp(); }, b);

/* ====================== data & boot ====================== */
async function loadCatalog() { S.products = (await API.catalog()) || []; pruneCart(); updateBadges(); if (S.page === 'home') updateGrid(); }
function consumeHash() {
  if (!/^#ml=/.test(location.hash)) return null;
  const q = new URLSearchParams(location.hash.slice(1)); history.replaceState(null, '', location.pathname + location.search + '#/home');
  return { token: q.get('ml'), type: q.get('t') };
}
async function boot() {
  Motion.init(); bindShell();
  S.cart = load('estore.cart', {}); S.wish = load('estore.wish', []); S.agree = false;
  renderDock(); applyBrand(); updateBadges(); updateHeader(); setNet(API.net);
  $('#view').innerHTML = `<div class="pg">${skel(3)}</div>`;
  const magic = consumeHash();
  try { await API.init(); } catch (e) { return fatal(e.message); }
  if (magic && magic.token) { try { S.me = await API.openSession(magic.token, magic.type); toast('Berhasil masuk', 'ok'); } catch (e) { toast(e.message, 'err'); } }
  const [c, s, m] = await Promise.allSettled([API.catalog(), API.store(), S.me ? Promise.resolve(S.me) : API.session()]);
  if (c.status !== 'fulfilled') return fatal(c.reason.message || 'Katalog gagal dimuat');
  S.products = c.value || []; if (s.status === 'fulfilled') S.store = s.value; if (m.status === 'fulfilled') S.me = m.value;
  pruneCart(); applyBrand(); renderDock(); updateHeader(); updateBadges();
  API.bus.addEventListener('signedout', () => { S.me = null; updateHeader(); renderDock(); if (['orders', 'help', 'admin'].includes(S.page)) route(); });
  window.addEventListener('hashchange', route); route();
}
Object.assign(ES, { go, route, loadCatalog, updateHeader, renderDock, renderCart, applyBrand, prod, isAdmin, urlOk, stockTag, cats, footHTML, loginWall });
if (document.readyState === 'complete') boot(); else document.addEventListener('DOMContentLoaded', boot);
})();
