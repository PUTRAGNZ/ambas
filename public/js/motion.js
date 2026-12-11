/* Estore v3 — motion.js
   GSAP + ScrollTrigger (CDN) untuk semua transisi, plus partikel mikro ringan.
   Aturan performa: hanya transform/opacity; partikel 30fps di canvas kecil; auto "lite mode" bila perangkat lemah / FPS rendah.
   Bila GSAP gagal dimuat, semua fungsi tetap bekerja tanpa animasi (tidak ada konten yang tersembunyi). */
(() => {
const g = window.gsap, hasG = !!g, hasST = hasG && !!window.ScrollTrigger;
if (hasST) g.registerPlugin(window.ScrollTrigger);
const mq = q => (window.matchMedia ? window.matchMedia(q).matches : false);
const reduce = mq('(prefers-reduced-motion: reduce)');
const canHover = mq('(hover:hover) and (pointer:fine)');
const root = document.documentElement;
const SS = (() => { try { return sessionStorage; } catch { return { getItem() {}, setItem() {} }; } })();
const anim = hasG && !reduce;
let lite = reduce || (navigator.hardwareConcurrency || 8) <= 3 || (navigator.deviceMemory || 4) <= 2 || SS.getItem('estore.lite') === '1';

/* ---------- partikel mikro ---------- */
let cv, cx, W = 0, H = 0, P = [], raf = 0, last = 0, on = false;
const rnd = (a, b) => a + Math.random() * (b - a);
const mk = () => ({ x: rnd(0, W), y: rnd(0, H), r: rnd(.5, 1.5), vx: rnd(-.1, .1), vy: rnd(-.2, -.05), a: rnd(.15, .5), ph: rnd(0, 6.28) });
function size() {
  if (!cv) return;
  const d = Math.min(window.devicePixelRatio || 1, 1.5);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = Math.round(W * d); cv.height = Math.round(H * d);
  cx.setTransform(d, 0, 0, d, 0, 0);
  P = Array.from({ length: W < 700 ? 24 : 42 }, mk);
}
function frame(t) {
  raf = requestAnimationFrame(frame);
  if (t - last < 33) return;
  const dt = Math.min(t - last, 70) / 16.7; last = t;
  cx.clearRect(0, 0, W, H);
  cx.fillStyle = '#cfd6ff';
  for (const p of P) {
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.y < -4) { p.y = H + 4; p.x = rnd(0, W); }
    if (p.x < -4) p.x = W + 4; else if (p.x > W + 4) p.x = -4;
    cx.globalAlpha = p.a * (.6 + .4 * Math.sin(t / 1700 + p.ph));
    cx.beginPath(); cx.arc(p.x, p.y, p.r, 0, 6.2832); cx.fill();
  }
}
function fxStart() { if (on || lite || !cx || document.hidden) return; on = true; last = 0; raf = requestAnimationFrame(frame); }
function fxStop() { on = false; cancelAnimationFrame(raf); if (cx) cx.clearRect(0, 0, W, H); }
function setLite(v) {
  lite = v; root.classList.toggle('lite', v);
  if (v) { fxStop(); if (cv) cv.hidden = true; if (hasG) g.killTweensOf('.amb i'); } else if (cv) { cv.hidden = false; fxStart(); }
}
/* ukur FPS nyata sesaat setelah load; di bawah ~38fps → lite mode otomatis (disimpan per sesi) */
function probe() {
  if (lite) return;
  let n = 0, t0 = 0;
  const step = t => { if (!t0) t0 = t; if (++n < 70) return requestAnimationFrame(step); if ((t - t0) / (n - 1) > 26) { SS.setItem('estore.lite', '1'); setLite(true); } };
  setTimeout(() => requestAnimationFrame(step), 1800);
}
function init() {
  root.classList.toggle('lite', lite);
  cv = document.getElementById('fx');
  if (cv && !reduce) {
    cx = cv.getContext('2d');
    if (cx) {
      size();
      let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(size, 200); }, { passive: true });
      document.addEventListener('visibilitychange', () => (document.hidden ? fxStop() : fxStart()));
      fxStart(); probe();
    }
  } else if (cv) cv.hidden = true;
  if (anim && !lite) { // cahaya ambient: melayang sangat pelan (transform saja)
    g.to('.amb i:nth-child(1)', { x: 90, y: 60, duration: 22, ease: 'sine.inOut', repeat: -1, yoyo: true });
    g.to('.amb i:nth-child(2)', { x: -80, y: -70, duration: 26, ease: 'sine.inOut', repeat: -1, yoyo: true });
  }
  const top = document.querySelector('.top');
  if (top) { let s = 0; window.addEventListener('scroll', () => { const v = window.scrollY > 6; if (v !== !!s) { s = v ? 1 : 0; top.classList.toggle('sc', v); } }, { passive: true }); }
  if (anim && canHover) hoverFx();
}

/* ---------- hover micro-interactions (desktop) ---------- */
function hoverFx() {
  const card = e => { const c = e.target.closest && e.target.closest('.pc'); return c && !c.contains(e.relatedTarget) ? c : null; };
  document.addEventListener('pointerover', e => { const c = card(e); if (c) g.to(c, { y: -5, duration: .35, ease: 'power2.out', overwrite: 'auto' }); });
  document.addEventListener('pointerout', e => { const c = card(e); if (c) g.to(c, { y: 0, duration: .5, ease: 'power3.out', overwrite: 'auto', clearProps: 'transform' }); });
  let pend = 0, ev;
  document.addEventListener('pointermove', e => {
    const c = e.target.closest && e.target.closest('.pc'); if (!c) return;
    ev = e; if (pend) return;
    pend = requestAnimationFrame(() => { pend = 0; const r = c.getBoundingClientRect(); c.style.setProperty('--mx', (ev.clientX - r.left) + 'px'); c.style.setProperty('--my', (ev.clientY - r.top) + 'px'); });
  }, { passive: true });
}

/* ---------- transisi halaman / konten ---------- */
const kill = el => { if (hasG && el) g.killTweensOf(el); };
function swap(el, getHtml, after) { // fade-out → ganti isi → fade-in
  if (!anim) { const h = getHtml(); if (h != null) el.innerHTML = h; after && after(); return; }
  g.killTweensOf(el);
  g.to(el, { autoAlpha: 0, y: -6, duration: .13, ease: 'power1.in', onComplete() {
    const h = getHtml(); if (h != null) el.innerHTML = h;
    g.set(el, { y: 10 }); after && after();
    g.to(el, { autoAlpha: 1, y: 0, duration: .38, ease: 'power3.out', clearProps: 'transform,opacity,visibility' });
  } });
}
function stagger(els, o = {}) {
  els = Array.from(els || []); if (!els.length) return;
  if (!anim) return;
  g.fromTo(els, { autoAlpha: 0, y: o.y ?? 16 }, { autoAlpha: 1, y: 0, duration: o.d ?? .55, stagger: o.s ?? .05, ease: 'power3.out', clearProps: 'transform,opacity,visibility', overwrite: 'auto' });
}
function page(rootEl, soft) { stagger(rootEl.querySelectorAll('[data-s]'), soft ? { s: .03, d: .4, y: 10 } : {}); reveal(rootEl); }
let trig = [], gtrig = [];
function killTriggers() { trig.forEach(t => t.kill()); gtrig.forEach(t => t.kill()); trig = []; gtrig = []; }
/* failsafe: apa pun yang terjadi, elemen yang disembunyikan untuk reveal tidak boleh tertinggal tak terlihat */
function safety(els) { setTimeout(() => { if (hasG) els.forEach(e => { if (e.isConnected && +g.getProperty(e, 'opacity') === 0) g.to(e, { autoAlpha: 1, y: 0, duration: .4, clearProps: 'transform,opacity,visibility', overwrite: 'auto' }); }); }, 4000); }
function reveal(rootEl) { // elemen [data-rv] muncul saat discroll (ScrollTrigger)
  const els = Array.from(rootEl.querySelectorAll('[data-rv]')); if (!els.length || !anim || !hasST) return;
  g.set(els, { autoAlpha: 0, y: 18 }); safety(els);
  trig.push(...window.ScrollTrigger.batch(els, { start: 'top 94%', once: true, onEnter: b => g.to(b, { autoAlpha: 1, y: 0, duration: .6, stagger: .08, ease: 'power3.out', clearProps: 'transform,opacity,visibility' }) }));
}
function grid(container) { // 12 kartu pertama stagger langsung, sisanya ScrollTrigger.batch
  if (!anim) return;
  const cards = Array.from(container.children).filter(c => c.classList.contains('pc')); if (!cards.length) return;
  gtrig.forEach(t => t.kill()); gtrig = [];
  const first = cards.slice(0, 12), rest = cards.slice(12);
  stagger(first, { s: .04, d: .5, y: 18 });
  if (rest.length && hasST) { g.set(rest, { autoAlpha: 0, y: 18 }); safety(rest); gtrig.push(...window.ScrollTrigger.batch(rest, { start: 'top 96%', once: true, onEnter: b => g.to(b, { autoAlpha: 1, y: 0, duration: .5, stagger: .05, ease: 'power3.out', clearProps: 'transform,opacity,visibility' }) })); }
  else if (rest.length) g.set(rest, { clearProps: 'all' });
}

/* ---------- modal / drawer / toast ---------- */
function modalIn(box, scrim) {
  if (!anim) return;
  g.killTweensOf([box, scrim]);
  g.fromTo(scrim, { opacity: 0 }, { opacity: 1, duration: .28, ease: 'power1.out' });
  g.fromTo(box, { y: 30, scale: .95, autoAlpha: 0 }, { y: 0, scale: 1, autoAlpha: 1, duration: .6, ease: 'back.out(1.5)', clearProps: 'transform' });
}
function modalOut(box, scrim, done) {
  if (!anim) return done();
  g.killTweensOf([box, scrim]);
  g.to(scrim, { opacity: 0, duration: .22 });
  g.to(box, { y: 18, scale: .97, autoAlpha: 0, duration: .24, ease: 'power2.in', onComplete: done });
}
function drawerIn(box, scrim) {
  if (!anim) return;
  g.killTweensOf([box, scrim]);
  g.fromTo(scrim, { opacity: 0 }, { opacity: 1, duration: .3 });
  g.fromTo(box, { xPercent: 100 }, { xPercent: 0, duration: .6, ease: 'power4.out', clearProps: 'transform' });
}
function drawerOut(box, scrim, done) {
  if (!anim) return done();
  g.killTweensOf([box, scrim]);
  g.to(scrim, { opacity: 0, duration: .25 });
  g.to(box, { xPercent: 100, duration: .32, ease: 'power3.in', onComplete: done });
}
function toastIn(el) { if (anim) g.fromTo(el, { y: -18, scale: .95, autoAlpha: 0 }, { y: 0, scale: 1, autoAlpha: 1, duration: .5, ease: 'back.out(1.7)', clearProps: 'transform' }); }
function toastOut(el, done) { if (!anim) return done(); g.to(el, { y: -12, autoAlpha: 0, duration: .26, ease: 'power2.in', onComplete: done }); }

/* ---------- navigasi: indikator aktif berpindah smooth ---------- */
function navMove(ind, btn, instant) {
  if (!ind || !btn) return;
  const w = btn.offsetWidth, h = btn.offsetHeight, x = btn.offsetLeft, y = btn.offsetTop;
  if (!w || !h) return;
  const vertical = btn.parentElement.clientHeight > btn.parentElement.clientWidth || getComputedStyle(btn.parentElement).flexDirection === 'column';
  ind.style.width = w + 'px'; ind.style.height = h + 'px';
  if (!anim || instant) { if (hasG) g.set(ind, { x, y, scaleX: 1, scaleY: 1 }); else ind.style.transform = `translate(${x}px,${y}px)`; return; }
  const tl = g.timeline({ defaults: { overwrite: 'auto' } });
  tl.to(ind, { x, y, duration: .55, ease: 'power3.out' }, 0);
  tl.fromTo(ind, vertical ? { scaleY: 1.14 } : { scaleX: 1.16 }, vertical ? { scaleY: 1, duration: .6, ease: 'elastic.out(1,.55)' } : { scaleX: 1, duration: .6, ease: 'elastic.out(1,.55)' }, 0);
  const ic = btn.querySelector('.ic'); if (ic) g.fromTo(ic, { y: 3, scale: .86 }, { y: 0, scale: 1, duration: .55, ease: 'back.out(2.2)', clearProps: 'transform' });
}

/* ---------- micro-effects ---------- */
function bump(el) { if (anim && el) g.fromTo(el, { scale: .6 }, { scale: 1, duration: .5, ease: 'back.out(3)', clearProps: 'transform' }); }
function shake(el) { if (!anim || !el) return; g.to(el, { keyframes: [{ x: -9, duration: .07 }, { x: 8, duration: .07 }, { x: -6, duration: .07 }, { x: 4, duration: .07 }, { x: 0, duration: .07 }], ease: 'power1.inOut', clearProps: 'transform' }); }
function count(el, to, fmt) {
  if (!el) return; const f = fmt || (v => Math.round(v).toLocaleString('id-ID'));
  if (!anim) { el.textContent = f(to); return; }
  const o = { v: 0 }; g.to(o, { v: to, duration: 1, ease: 'power2.out', onUpdate: () => { el.textContent = f(o.v); }, onComplete: () => { el.textContent = f(to); } });
}
function expand(panel, open) {
  if (!anim) { panel.style.height = open ? 'auto' : '0px'; return; }
  g.killTweensOf(panel); g.to(panel, { height: open ? 'auto' : 0, duration: .38, ease: 'power2.inOut' });
}
function bars(rootEl) {
  if (!anim) return;
  const r = rootEl.querySelectorAll('.chart rect'); if (r.length) g.from(r, { scaleY: 0, transformOrigin: '50% 100%', duration: .7, stagger: { amount: .4 }, ease: 'power3.out' });
  const b = rootEl.querySelectorAll('.bl .tr i'); if (b.length) g.from(b, { scaleX: 0, duration: .8, stagger: .08, ease: 'power3.out' });
}
function fade(el) { if (anim && el) g.fromTo(el, { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: .35, ease: 'power2.out', clearProps: 'transform,opacity,visibility' }); }

window.Motion = { init, swap, stagger, page, reveal, grid, killTriggers, modalIn, modalOut, drawerIn, drawerOut, toastIn, toastOut, navMove, bump, shake, count, expand, bars, fade, kill,
  get lite() { return lite; }, setLite, get anim() { return anim; } };
})();
