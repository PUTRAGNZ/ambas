/* Estore v3.1 — admin.js: dashboard admin (Ringkasan · Pesanan · Produk · Kupon · Lisensi · Tiket · Pengaturan). Semua data lewat /api/admin/* */
(() => {
const { $, $$, esc, rp, fmtDate, val, debounce, ic, pic, fld, area, sel, chk, tagStatus, skel, copy, toast, run, Modal, S, act, views, dh } = ES;
const TABS = [['ov', 'Ringkasan', 'chart'], ['or', 'Pesanan', 'receipt'], ['pr', 'Produk', 'box'], ['cp', 'Kupon', 'percent'], ['li', 'Lisensi', 'key'], ['tk', 'Tiket', 'chat'], ['st', 'Pengaturan', 'gear']];
const PRESET = ['Minecraft Plugin', 'Resource Pack', 'Skript', 'Konfigurasi', 'Template Website', 'Aset Digital', 'Digital Lainnya'];
let tkn = 0;
const empty = (i, t) => `<div class="empty glass">${ic(i)}<b>${t}</b></div>`;

/* ---------- kerangka ---------- */
views.admin = async ctx => {
  if (!S.me) return ctx.paint(ES.loginWall('shield', 'Area admin', 'Masuk dengan akun admin untuk mengelola toko.'));
  if (!ES.isAdmin()) return ctx.paint(`<div class="empty glass" data-s>${ic('lock')}<b>Akses ditolak</b><p>Akun ini bukan admin.</p><button class="btn" data-a="nav" data-p="home">Kembali ke beranda</button></div>`);
  if (!S.me.adminOk) return ctx.paint(`<div class="empty glass" data-s>${ic('shield')}<b>Verifikasi perangkat admin</b><p>Perangkat ini belum diverifikasi. Kami kirim kode 6 digit ke <b>${esc(S.me.email)}</b>. Cukup sekali per perangkat.</p><button class="btn lg" data-a="agate">Kirim kode</button></div>`);
  const at = S.at || 'ov';
  ctx.paint(`<div class="pg"><h1 data-s>Dashboard Admin</h1><div class="chips ahd" data-s role="tablist">${TABS.map(([k, l, i]) => `<button class="chip ${k === at ? 'on' : ''}" role="tab" data-a="atb" data-t="${k}">${ic(i)} ${l}</button>`).join('')}</div><div id="ad" style="margin-top:8px">${skel(3)}</div></div>`, () => loadTab(at));
};
act.agate = b => run(async () => { await API.adminOtp(); ES.adminCode(); }, b);
act.atb = b => { $$('.ahd .chip').forEach(x => x.classList.toggle('on', x === b)); loadTab(b.dataset.t); };
async function loadTab(tab) {
  S.at = tab; const t = ++tkn, a = $('#ad'); if (!a) return; a.innerHTML = skel(3);
  try { const r = await T[tab](); if (t !== tkn || !$('#ad')) return; paintAd(r.html, r.after); }
  catch (e) { if (t === tkn && $('#ad')) $('#ad').innerHTML = `<div class="empty glass">${ic('x')}<b>Gagal memuat</b><p>${esc(e.message)}</p><button class="btn" data-a="aref">Coba lagi</button></div>`; }
}
function paintAd(html, after) { const a = $('#ad'); if (!a) return; a.innerHTML = html; after && after(a); Motion.page(a, true); }
const reload = () => loadTab(S.at || 'ov');
act.aref = reload;
const confirmBox = (title, text, a, id, danger = true) => Modal.open(`${dh(title)}<div class="db"><p class="muted">${text}</p></div><div class="df"><button class="btn ghost" data-a="mx">Batal</button><button class="btn ${danger ? 'danger' : ''}" data-a="${a}" data-id="${esc(id)}">Ya, lanjutkan</button></div>`, { label: title });
const T = {};

/* ---------- ringkasan ---------- */
const bars = d => {
  const W = 600, H = 170, n = d.length, bw = W / n, max = Math.max(1, ...d.map(x => x.revenue));
  return `<svg class="chart" viewBox="0 0 ${W} ${H + 22}" role="img" aria-label="Grafik pendapatan harian"><defs><linearGradient id="bgr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8b9dff"/><stop offset="1" stop-color="#8b9dff" stop-opacity=".25"/></linearGradient></defs>${[0, .5, 1].map(f => `<line class="gl" x1="0" x2="${W}" y1="${(H - f * H).toFixed(1)}" y2="${(H - f * H).toFixed(1)}"/>`).join('')}${d.map((x, i) => { const h = Math.round(x.revenue / max * H); return `<rect x="${(i * bw + bw * .17).toFixed(1)}" y="${H - h}" width="${(bw * .66).toFixed(1)}" height="${x.revenue ? Math.max(h, 2) : 0}" rx="3" fill="url(#bgr)"><title>${x.date}: ${rp(x.revenue)} · ${x.sales} penjualan</title></rect>`; }).join('')}<text class="ax" x="0" y="${H + 16}">${esc(d[0].date.slice(5))}</text><text class="ax" x="${W}" y="${H + 16}" text-anchor="end">${esc(d[n - 1].date.slice(5))}</text></svg>`;
};
T.ov = async () => {
  const days = S.ad || 7, [s, o, p] = await Promise.all([API.stats(days), API.orders('PAID'), API.products()]), t = s.totals;
  const top = {}; o.forEach(x => x.items.forEach(i => { const e = top[i.id] ||= { name: i.name, q: 0, rev: 0 }; e.q += i.qty; e.rev += i.price * i.qty; }));
  const tl = Object.values(top).sort((a, b) => b.rev - a.rev).slice(0, 5), low = p.filter(x => x.stock >= 0 && x.stock <= 3), cmax = Math.max(1, ...s.categories.map(c => c.revenue));
  const card = (l, n, f) => `<div class="stat glass" data-s><small>${l}</small><b data-n="${n}" data-f="${f || ''}">0</b></div>`;
  return { html: `<div class="row sp fw mb"><div class="chips"><button class="chip ${days === 7 ? 'on' : ''}" data-a="adays" data-d="7">7 hari</button><button class="chip ${days === 30 ? 'on' : ''}" data-a="adays" data-d="30">30 hari</button></div><button class="btn ghost sm" data-a="acsv">${ic('download')} Ekspor CSV</button></div>
<div class="stats">${card('Pendapatan', t.revenue, 'rp')}${card('Penjualan', t.sales)}${card('Menunggu', t.pending)}${card('Produk', t.products)}${card('Lisensi aktif', t.licenses)}</div>
<div class="glass" style="padding:16px" data-s><h4>Pendapatan harian</h4>${bars(s.daily)}</div>
<div class="g2 mt" style="gap:14px"><div class="glass" style="padding:16px" data-s><h4>Per kategori</h4>${s.categories.length ? s.categories.map(c => `<div class="bl"><div class="t"><span>${esc(c.name)}</span><b>${rp(c.revenue)}</b></div><div class="tr"><i style="width:${Math.max(4, Math.round(c.revenue / cmax * 100))}%"></i></div></div>`).join('') : '<p class="muted small mt">Belum ada penjualan pada periode ini.</p>'}</div>
<div class="glass" style="padding:16px" data-s><h4>Produk terlaris</h4>${tl.length ? tl.map(x => `<div class="row sp" style="padding:8px 0;border-bottom:1px solid var(--hair)"><span class="small">${esc(x.name)} <span class="dim">×${x.q}</span></span><b class="small">${rp(x.rev)}</b></div>`).join('') : '<p class="muted small mt">Belum ada data.</p>'}</div></div>
${low.length ? `<div class="ann mt" data-s>${ic('bolt')}<span><b>Stok menipis:</b> ${low.map(x => `${esc(x.name)} (${x.stock})`).join(', ')}</span></div>` : ''}`,
  after: a => { $$('[data-n]', a).forEach(e => Motion.count(e, +e.dataset.n, e.dataset.f === 'rp' ? rp : undefined)); Motion.bars(a); } };
};
act.adays = b => { S.ad = +b.dataset.d; reload(); };
act.acsv = b => run(() => API.downloadCsv(), b);

/* ---------- pesanan ---------- */
const orow = o => `<div class="lrow glass"><div class="lm"><div class="row fw"><b>${esc(o.reference)}</b>${tagStatus(o.status)}<span class="tag">${esc(o.payment_mode || '')}</span></div><small>${esc(o.email)} · ${fmtDate(o.created_at)}</small><small>${o.items.map(i => esc(i.name) + ' ×' + i.qty).join(', ')}</small>${o.proof_note ? `<small>📝 ${esc(o.proof_note)}</small>` : ''}</div>
<div class="lr"><b>${rp(o.total_amount)}</b><div class="ac">${o.status === 'PENDING' ? `<button class="btn sm" data-a="aapp" data-id="${o.id}">${ic('check')} Konfirmasi lunas</button>` : ''}${o.status === 'PAID' ? `<button class="btn sm ghost" data-a="ares" data-id="${o.id}">${ic('mail')} Kirim ulang</button>` : ''}</div></div></div>`;
async function orList() {
  const b = $('#ol'); if (!b) return; const l = await API.orders(S.of2 || '', S.oq || '');
  if ($('#ol')) { $('#ol').innerHTML = l.length ? l.map(orow).join('') : empty('receipt', 'Tidak ada pesanan'); Motion.page($('#ol'), true); }
}
T.or = async () => ({ html: `<div class="chips mb">${[['', 'Semua'], ['PENDING', 'Menunggu'], ['PAID', 'Lunas'], ['EXPIRED', 'Kedaluwarsa']].map(([k, l]) => `<button class="chip ${(S.of2 || '') === k ? 'on' : ''}" data-a="aof" data-f="${k}">${l}</button>`).join('')}</div><label class="sr" for="oq">Cari</label><input class="inp mb" id="oq" placeholder="Cari referensi atau email…" value="${esc(S.oq || '')}"><div id="ol">${skel(3)}</div>`, after: () => orList().catch(e => toast(e.message, 'err')) });
act.aof = b => { S.of2 = b.dataset.f; $$('.chips .chip').forEach(x => x.classList.toggle('on', x === b)); orList().catch(e => toast(e.message, 'err')); };
act.aapp = b => run(async () => { const r = await API.approve(b.dataset.id); toast(r.ok ? 'Pesanan dilunaskan & produk dikirim' : 'Pesanan sudah diproses', r.ok ? 'ok' : ''); await orList(); }, b);
act.ares = b => run(async () => { await API.resendOrder(b.dataset.id); toast('Email terkirim ulang', 'ok'); }, b);

/* ---------- produk ---------- */
T.pr = async () => {
  const P = await API.products(); S.ap = P;
  return { html: `<div class="row sp mb"><span class="muted small">${P.length} produk</span><button class="btn" data-a="pe" data-id="">${ic('plus')} Produk baru</button></div>${P.length ? P.map(p => `<div class="lrow glass"><div class="row grow" style="min-width:0;flex:1 1 260px">${pic(p, 'thumb')}<div class="lm"><b>${esc(p.name)}</b><small>${esc(p.category)} · ${rp(p.price)}${p.version ? ' · v' + esc(p.version) : ''}</small><div class="row fw">${ES.stockTag(p)}${p.has_license ? '<span class="tag info">Lisensi</span>' : ''}<span class="tag">${p.delivery_type === 'link' ? 'Link' : p.file_path ? 'File ✓' : 'File ✗'}</span></div></div></div>
<div class="lr"><div class="ac"><button class="btn sm ghost" data-a="pe" data-id="${p.id}">${ic('edit')} Edit</button><button class="btn sm ghost icon" data-a="pdu" data-id="${p.id}" aria-label="Duplikat">${ic('copy')}</button><button class="btn sm ghost icon" data-a="pan" data-id="${p.id}" aria-label="Umumkan">${ic('bolt')}</button><button class="btn sm ghost icon" data-a="pdel" data-id="${p.id}" aria-label="Hapus">${ic('trash')}</button></div></div></div>`).join('') : empty('box', 'Belum ada produk')}` };
};
function pform(id) {
  const p = id ? S.ap.find(x => x.id === id) : { name: '', category: PRESET[0], price: '', strike_price: '', stock: -1, delivery_type: 'file', auto_update: true, max_devices: 1, gallery: [] };
  if (!p) return; const cl = [...new Set([...PRESET, ...S.ap.map(x => x.category)])];
  Modal.open(`${dh(id ? 'Edit produk' : 'Produk baru')}<div class="db"><datalist id="pf_cl">${cl.map(c => `<option value="${esc(c)}">`).join('')}</datalist><input type="hidden" id="pf_id" value="${esc(id || '')}"><input type="hidden" id="pf_fp" value="${esc(p.file_path || '')}">
${fld('pf_name', 'Nama produk', p.name, { attr: 'maxlength="120"' })}<div class="g2">${fld('pf_cat', 'Kategori', p.category, { list: 'pf_cl' })}${fld('pf_badge', 'Badge (opsional)', p.badge || '', { ph: 'Terlaris / Baru', attr: 'maxlength="24"' })}</div>
<div class="g2">${fld('pf_price', 'Harga (Rp)', p.price, { type: 'number', attr: 'min="0" inputmode="numeric"' })}${fld('pf_strike', 'Harga coret (opsional)', p.strike_price ?? '', { type: 'number', attr: 'min="0" inputmode="numeric"' })}</div>
<div class="g2">${fld('pf_stock', 'Stok', p.stock === -1 ? '' : p.stock, { type: 'number', attr: `min="0" ${p.stock === -1 ? 'disabled' : ''}` })}<div style="padding-top:26px">${chk('pf_unl', 'Stok tak terbatas', p.stock === -1)}</div></div>
<div class="g2">${fld('pf_ver', 'Versi', p.version || '', { ph: '1.0.0' })}${fld('pf_comp', 'Kompatibilitas', p.compat || '', { ph: 'Paper/Purpur 1.20–1.21' })}</div>
${area('pf_desc', 'Deskripsi', p.description || '', 4)}${area('pf_chg', 'Changelog', p.changelog || '', 3)}
<div class="k">Gambar sampul</div><div class="row mb mt"><input class="inp grow" id="pf_img" placeholder="https://… atau unggah" value="${esc(p.image_url || '')}"><label class="btn ghost sm" style="cursor:pointer">${ic('upload')} Unggah<input type="file" id="pf_cimgf" accept="image/*" hidden></label></div>
<div class="k">Galeri (satu URL per baris)</div><textarea class="inp mt" id="pf_gal" rows="3">${esc((p.gallery || []).join('\n'))}</textarea><label class="btn ghost sm mt mb" style="cursor:pointer">${ic('upload')} Unggah gambar galeri<input type="file" id="pf_galf" accept="image/*" multiple hidden></label>
${sel('pf_dt', 'Pengiriman', [['file', 'File (unggah ke penyimpanan privat)'], ['link', 'Link eksternal']], p.delivery_type)}
<div id="pf_fb" ${p.delivery_type === 'link' ? 'hidden' : ''}><div class="row mb"><label class="btn ghost sm" style="cursor:pointer">${ic('upload')} Pilih file<input type="file" id="pf_filef" hidden></label><span class="small muted grow" id="pf_fn">${p.file_path ? esc(p.file_path.replace(/^\d+-(?:[0-9a-f]{6}-)?/, '')) : 'Belum ada file (.jar .zip .mcpack .rar .7z .pdf …)'}</span></div></div>
<div id="pf_lb" ${p.delivery_type === 'link' ? '' : 'hidden'}>${fld('pf_ext', 'Link unduhan', p.external_url || '', { ph: 'https://…' })}</div>
${chk('pf_lic', 'Buat lisensi otomatis per pembelian', p.has_license)}<div id="pf_mdb" ${p.has_license ? '' : 'hidden'}>${fld('pf_md', 'Maks. perangkat per lisensi', p.max_devices || 1, { type: 'number', attr: 'min="1"' })}</div>${chk('pf_au', 'Beri tahu pembeli lewat email saat ada versi baru', p.auto_update !== false)}</div>
<div class="df"><button class="btn ghost" data-a="mx">Batal</button><button class="btn" data-a="psv">Simpan</button></div>`, { label: 'Form produk', wide: true });
}
act.pe = b => pform(b.dataset.id);
act.psv = b => run(async () => {
  const id = val('pf_id'), dt = val('pf_dt');
  const r = await API.saveProduct({ id: id || undefined, name: val('pf_name'), category: val('pf_cat'), badge: val('pf_badge'), price: val('pf_price'), strike_price: val('pf_strike'), stock: val('pf_unl') ? -1 : val('pf_stock'), version: val('pf_ver'), compat: val('pf_comp'), description: val('pf_desc'), changelog: val('pf_chg'),
    image_url: val('pf_img'), gallery: val('pf_gal').split('\n').map(x => x.trim()).filter(Boolean), delivery_type: dt, file_path: val('pf_fp'), external_url: val('pf_ext'), has_license: val('pf_lic'), max_devices: val('pf_md'), auto_update: val('pf_au') });
  Modal.close(); toast(r.notified ? 'Tersimpan — pembeli diberi tahu soal pembaruan' : 'Produk tersimpan', 'ok'); await ES.loadCatalog(); reload();
}, b);
act.pdu = b => run(async () => { await API.dupProduct(b.dataset.id); toast('Produk diduplikat', 'ok'); await ES.loadCatalog(); reload(); }, b);
act.pan = b => run(async () => { const r = await API.announce(b.dataset.id); toast(`Diumumkan ke Discord, ${r.emailed} email terkirim`, 'ok'); }, b);
act.pdel = b => confirmBox('Hapus produk?', 'Produk akan dihapus permanen dari katalog. Pesanan lama tetap tersimpan.', 'pdel2', b.dataset.id);
act.pdel2 = b => run(async () => { await API.delProduct(b.dataset.id); Modal.close(); toast('Produk dihapus'); await ES.loadCatalog(); reload(); }, b);
const upl = async (el, fn) => { const s = $('#pf_fn'); try { await fn(); } catch (e) { toast(e.message, 'err'); } finally { el.value = ''; } void s; };
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'pf_unl') { const s = $('#pf_stock'); s.disabled = t.checked; if (t.checked) s.value = ''; }
  else if (t.id === 'pf_dt') { $('#pf_fb').hidden = t.value === 'link'; $('#pf_lb').hidden = t.value !== 'link'; }
  else if (t.id === 'pf_lic') $('#pf_mdb').hidden = !t.checked;
  else if (t.id === 'pf_cimgf' && t.files[0]) { toast('Mengunggah gambar…'); await upl(t, async () => { $('#pf_img').value = (await API.uploadImage(t.files[0])).url; toast('Gambar terunggah', 'ok'); }); }
  else if (t.id === 'pf_galf' && t.files.length) { toast('Mengunggah galeri…'); await upl(t, async () => { const g = $('#pf_gal'), a = g.value.trim() ? g.value.trim().split('\n') : []; for (const f of [...t.files].slice(0, 8)) a.push((await API.uploadImage(f)).url); g.value = a.join('\n'); toast('Galeri diperbarui', 'ok'); }); }
  else if (t.id === 'pf_filef' && t.files[0]) { const f = t.files[0], n = $('#pf_fn'); n.textContent = 'Mengunggah ' + f.name + '…'; await upl(t, async () => { $('#pf_fp').value = await API.uploadFile(f); n.textContent = f.name + ' ✓ terunggah'; toast('File terunggah', 'ok'); }); }
  else if (t.id === 's_qrisf' && t.files[0]) { toast('Mengunggah QRIS…'); await upl(t, async () => { $('#s_qris').value = (await API.uploadImage(t.files[0])).url; toast('QRIS terunggah — klik Simpan', 'ok'); }); }
});

/* ---------- kupon ---------- */
T.cp = async () => {
  const C = await API.coupons(); S.ac = C;
  return { html: `<div class="row sp mb"><span class="muted small">${C.length} kode promo</span><button class="btn" data-a="ce" data-id="">${ic('plus')} Kode baru</button></div>${C.length ? C.map(c => `<div class="lrow glass"><div class="lm"><div class="row fw"><b>${esc(c.code)}</b><span class="tag ${c.is_active ? 'ok' : 'bad'}">${c.is_active ? 'Aktif' : 'Nonaktif'}</span></div><small>${c.discount_type === 'percent' ? c.discount_value + '%' : rp(c.discount_value)} · min ${rp(c.min_purchase || 0)} · dipakai ${c.used_count || 0}${c.max_uses ? '/' + c.max_uses : ''}${c.expires_at ? ' · s/d ' + fmtDate(c.expires_at) : ''}</small></div><div class="lr"><div class="ac"><button class="btn sm ghost" data-a="ce" data-id="${c.id}">${ic('edit')} Edit</button><button class="btn sm ghost icon" data-a="cdl" data-id="${c.id}" aria-label="Hapus">${ic('trash')}</button></div></div></div>`).join('') : empty('percent', 'Belum ada kode promo')}` };
};
const dtl = v => { if (!v) return ''; const d = new Date(v), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
act.ce = b => {
  const id = b.dataset.id, c = id ? S.ac.find(x => x.id === id) : { code: '', discount_type: 'percent', discount_value: 10, min_purchase: 0, is_active: true };
  Modal.open(`${dh(id ? 'Edit kode promo' : 'Kode promo baru')}<div class="db"><input type="hidden" id="c_id" value="${esc(id)}">${fld('c_code', 'Kode', c.code, { ph: 'HEMAT10', attr: 'maxlength="24" autocapitalize="characters"' })}
<div class="g2">${sel('c_type', 'Jenis diskon', [['percent', 'Persen (%)'], ['fixed', 'Nominal (Rp)']], c.discount_type)}${fld('c_val', 'Nilai', c.discount_value, { type: 'number', attr: 'min="1"' })}</div>
<div class="g2">${fld('c_min', 'Minimal belanja', c.min_purchase || 0, { type: 'number', attr: 'min="0"' })}${fld('c_max', 'Kuota (kosong = tak terbatas)', c.max_uses ?? '', { type: 'number', attr: 'min="1"' })}</div>
${fld('c_exp', 'Kedaluwarsa (opsional)', dtl(c.expires_at), { type: 'datetime-local' })}${chk('c_act', 'Aktif', c.is_active !== false)}</div><div class="df"><button class="btn ghost" data-a="mx">Batal</button><button class="btn" data-a="csv2">Simpan</button></div>`, { label: 'Kode promo' });
};
act.csv2 = b => run(async () => { await API.saveCoupon({ id: val('c_id') || undefined, code: val('c_code'), discount_type: val('c_type'), discount_value: val('c_val'), min_purchase: val('c_min'), max_uses: val('c_max'), expires_at: val('c_exp') ? new Date(val('c_exp')).toISOString() : '', is_active: val('c_act') }); Modal.close(); toast('Kode promo tersimpan', 'ok'); reload(); }, b);
act.cdl = b => confirmBox('Hapus kode promo?', 'Kode ini tidak bisa dipakai lagi.', 'cdl2', b.dataset.id);
act.cdl2 = b => run(async () => { await API.delCoupon(b.dataset.id); Modal.close(); toast('Kode dihapus'); reload(); }, b);

/* ---------- lisensi ---------- */
const lrow = l => `<div class="lrow glass"><div class="lm"><div class="row fw"><code>${esc(l.license_key)}</code><button class="btn sm ghost icon" data-a="cpy" data-t="${esc(l.license_key)}" aria-label="Salin">${ic('copy')}</button><span class="tag ${l.is_revoked ? 'bad' : 'ok'}">${l.is_revoked ? 'Dicabut' : 'Aktif'}</span></div><small>${esc(l.email || '')} · ${(l.bound_devices || []).length}/${l.max_devices} perangkat · ${fmtDate(l.created_at)}</small></div>
<div class="lr"><div class="ac"><button class="btn sm ghost" data-a="lac" data-id="${l.id}" data-k="reset">Reset perangkat</button>${l.is_revoked ? `<button class="btn sm" data-a="lac" data-id="${l.id}" data-k="restore">Pulihkan</button>` : `<button class="btn sm danger" data-a="lac" data-id="${l.id}" data-k="revoke">Cabut</button>`}</div></div></div>`;
async function liList() { const l = await API.licenses(S.lq || ''); const b = $('#ll'); if (b) { b.innerHTML = l.length ? l.map(lrow).join('') : empty('key', 'Tidak ada lisensi'); Motion.page(b, true); } }
T.li = async () => ({ html: `<label class="sr" for="lq">Cari</label><input class="inp mb" id="lq" placeholder="Cari license key atau email…" value="${esc(S.lq || '')}"><div id="ll">${skel(3)}</div>`, after: () => liList().catch(e => toast(e.message, 'err')) });
act.lac = b => run(async () => { await API.licenseAct(b.dataset.id, b.dataset.k); toast('Lisensi diperbarui', 'ok'); await liList(); }, b);

/* ---------- tiket ---------- */
const tkRow = t => { const m = (t.ticket_messages || []).slice().sort((a, b) => new Date(a.created_at) - new Date(b.created_at)); return `<article class="tkc glass"><div class="row sp fw"><b>${esc(t.subject)}</b>${tagStatus(t.status)}</div><small class="dim">${esc(t.email || '')} · ${fmtDate(t.created_at)}</small>${m.map(x => `<div class="msg ${x.sender_role === 'admin' ? 'me' : ''}"><small>${x.sender_role === 'admin' ? 'Admin' : 'Pembeli'} · ${fmtDate(x.created_at)}</small>${esc(x.body)}</div>`).join('')}${t.status !== 'CLOSED' ? `<div class="row mt"><label class="sr" for="ar_${t.id}">Balas</label><input class="inp grow" id="ar_${t.id}" placeholder="Balas pembeli…" maxlength="2000"><button class="btn" data-a="atr" data-id="${t.id}" aria-label="Kirim">${ic('chat')}</button></div><button class="link mt" data-a="atc" data-id="${t.id}">Tutup tiket</button>` : ''}</article>`; };
T.tk = async () => { const L = await API.tickets(); return { html: L.length ? L.map(tkRow).join('') : empty('chat', 'Belum ada tiket') }; };
act.atr = b => run(async () => { await API.ticketReply(b.dataset.id, val('ar_' + b.dataset.id)); toast('Balasan terkirim', 'ok'); reload(); }, b);
act.atc = b => run(async () => { await API.ticketClose(b.dataset.id); toast('Tiket ditutup'); reload(); }, b);

/* ---------- pengaturan ---------- */
T.st = async () => {
  const [s, d] = await Promise.all([API.settings(), API.devices()]), o = location.origin;
  return { html: `<div class="glass" style="padding:18px" data-s><h4 class="mb">Identitas & kontak</h4>${fld('s_name', 'Nama toko', s.store_name || '')}${fld('s_logo', 'URL logo', s.store_logo_url || '', { ph: 'https://…' })}${fld('s_tag', 'Tagline', s.tagline || '')}${fld('s_ban', 'Teks banner pengumuman', s.banner_text || '')}<div class="g2">${fld('s_wa', 'Link WhatsApp', s.whatsapp_url || '', { ph: 'https://wa.me/62…' })}${fld('s_dc', 'Link undangan Discord', s.discord_invite_url || '')}</div>${area('s_terms', 'Syarat & Ketentuan', s.terms_text || '', 4)}</div>
<div class="glass mt" style="padding:18px" data-s><h4 class="mb">Pembayaran & operasional</h4>${sel('s_pm', 'Mode pembayaran', [['manual', 'Manual (QRIS/transfer + kode unik)'], ['qris_auto', 'QRIS otomatis (webhook mutasi)'], ['tripay', 'Tripay (gateway)']], s.payment_mode)}
${chk('s_auto', 'Kirim produk otomatis saat pembayaran terdeteksi (tanpa approval)', !s.require_admin_approval)}${chk('s_pe', 'Pembayaran aktif', s.payments_enabled !== false)}${chk('s_mt', 'Mode pemeliharaan (nonaktifkan pembelian)', s.maintenance_mode)}
<div class="row mb"><input class="inp grow" id="s_qris" placeholder="URL gambar QRIS" value="${esc(s.manual_qris_url || '')}"><label class="btn ghost sm" style="cursor:pointer">${ic('upload')} Unggah<input type="file" id="s_qrisf" accept="image/*" hidden></label></div>${area('s_bank', 'Info rekening / instruksi transfer', s.manual_bank_info || '', 3)}
<div class="soft" style="padding:12px;margin-bottom:12px"><div class="k">Webhook (isi di aplikasi mutasi / dashboard Tripay)</div><div class="small mt" style="word-break:break-all">Mutasi: <code>${esc(o)}/api/webhook/mutasi</code> · header <code>X-Secret: ${esc(s.webhook_secret_key || '')}</code></div><div class="small mt" style="word-break:break-all">Tripay callback: <code>${esc(o)}/api/webhook/tripay</code></div><button class="btn sm ghost mt" data-a="cpy" data-t="${esc(s.webhook_secret_key || '')}">${ic('copy')} Salin secret</button></div>
${fld('s_whs', 'Discord webhook — penjualan', s.discord_webhook_sales || '', { ph: 'https://discord.com/api/webhooks/…' })}${fld('s_whr', 'Discord webhook — rilis & update', s.discord_webhook_releases || '', { ph: 'https://discord.com/api/webhooks/…' })}</div>
<button class="btn lg block mt" data-a="ssv">Simpan pengaturan</button>
<div class="glass mt" style="padding:18px" data-s><h4 class="mb">Perangkat admin terverifikasi</h4><div id="adv">${ES.devicesHTML(d.devices, d.current)}</div></div>` };
};
act.ssv = b => run(async () => {
  await API.saveSettings({ store_name: val('s_name'), store_logo_url: val('s_logo'), tagline: val('s_tag'), banner_text: val('s_ban'), whatsapp_url: val('s_wa'), discord_invite_url: val('s_dc'), terms_text: val('s_terms'), payment_mode: val('s_pm'), require_admin_approval: !val('s_auto'), maintenance_mode: val('s_mt'), payments_enabled: val('s_pe'), manual_qris_url: val('s_qris'), manual_bank_info: val('s_bank'), discord_webhook_sales: val('s_whs'), discord_webhook_releases: val('s_whr') });
  S.store = await API.store(); ES.applyBrand(); toast('Pengaturan tersimpan', 'ok');
}, b);

/* pencarian pesanan / lisensi (debounce) */
document.addEventListener('input', debounce(e => {
  if (e.target.id === 'oq') { S.oq = e.target.value; orList().catch(x => toast(x.message, 'err')); }
  else if (e.target.id === 'lq') { S.lq = e.target.value; liList().catch(x => toast(x.message, 'err')); }
}, 350));
})();
