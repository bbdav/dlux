// Shared page behaviour: theme, menu, lightbox, carousels, copy email, filters.
// Everything is delegated from document so it also works for content the chat
// page injects into its side pane.
import './inspect';

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<T>(s)];
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// The address is assembled at runtime so it is not sitting in the HTML for scrapers.
const EMAIL = ['contact', 'dlux.ca'].join('@');

/** Fill in obfuscated email text and mailto links inside `root`. */
export function hydrate(root: ParentNode = document) {
  $$('.em', root).forEach((el) => { el.textContent = EMAIL; });
  $$<HTMLAnchorElement>('a[data-mail]', root).forEach((a) => { a.href = 'mailto:' + EMAIL; });
  // Saved list/tiles choice (the page itself sets it inline before paint).
  try {
    if (localStorage.getItem('workView') === 'tiles' && root !== document) {
      $$('.wl', root).forEach((l) => l.classList.add('tiles'));
      $$('.vbtn', root).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === 'tiles')));
    }
  } catch { /* private mode */ }
  // Say when a link opens a new tab.
  $$<HTMLAnchorElement>('a[target="_blank"]:not([data-nt])', root).forEach((a) => {
    a.dataset.nt = '';
    const l = a.getAttribute('aria-label');
    if (l) a.setAttribute('aria-label', l + ' (opens in a new tab)');
    else a.insertAdjacentHTML('beforeend', '<span class="sr"> (opens in a new tab)</span>');
  });
}

/* ---------------------------------------------------------------- theme */
function syncTheme() {
  const dark = document.body.classList.contains('dark');
  $$('.theme').forEach((b) => {
    const l = dark ? 'Switch to light theme' : 'Switch to dark theme';
    b.setAttribute('aria-label', l); b.title = l;
  });
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}
function toggleTheme() {
  const dark = document.body.classList.toggle('dark');
  try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch { /* private mode */ }
  $$('.theme').forEach((b) => { b.classList.remove('flip'); void b.offsetWidth; b.classList.add('flip'); });
  syncTheme();
}

/* ---------------------------------------------------------------- menu */
function setMenu(open: boolean, focusBtn = false) {
  const menu = $('#menu'); const btn = $('.menuBtn');
  if (!menu || !btn) return;
  menu.hidden = !open;
  if (open) menu.classList.add('rise');
  btn.setAttribute('aria-expanded', String(open));
  btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  document.body.classList.toggle('menu-open', open);
  if (focusBtn) btn.focus();
}

/* ---------------------------------------------------------------- lightbox */
// Images sit on a track of three slots (previous, current, next), all loaded.
// Stepping slides the whole track by one slot, then quietly re-centres it, so
// the motion is continuous and the current image never reloads.
type Shot = { src: string; alt: string };
let lb: { imgs: Shot[]; i: number; cap: string; vid?: string; opener: HTMLElement } | null = null;

const lbEl = () => $('.lb');
const GAP = 24;
let track: HTMLElement | null = null;
let settling: (() => void) | null = null;

/** Decode ahead of time, so a picture's first appearance doesn't stall the slide. */
const ready = (img: HTMLImageElement) => img.decode().catch(() => { /* swapped or broken: slide anyway */ });

function slot(s: Shot, pos: number, current = false) {
  const el = document.createElement('div');
  el.className = 'lbslot';
  el.style.transform = `translateX(calc(${pos * 100}% + ${pos * GAP}px))`;
  if (!current) el.setAttribute('aria-hidden', 'true');
  const img = document.createElement('img');
  img.className = 'lbimg'; img.decoding = 'async'; img.draggable = false;
  img.src = s.src; img.alt = current ? s.alt : '';
  ready(img);
  el.appendChild(img);
  return el;
}

function fillTrack() {
  if (!lb || !track) return;
  z = { s: 1, x: 0, y: 0 }; lbEl()?.classList.remove('zoomed');
  const n = lb.imgs.length, at = (k: number) => lb!.imgs[(k + n) % n];
  track.replaceChildren(...(n > 1 ? [slot(at(lb.i - 1), -1), slot(at(lb.i), 0, true), slot(at(lb.i + 1), 1)] : [slot(at(lb.i), 0, true)]));
}

function syncLbText() {
  const d = lbEl(); if (!d || !lb) return;
  const multi = lb.imgs.length > 1;
  $('.lbc', d)!.textContent = multi ? `${lb.i + 1} of ${lb.imgs.length}` : '';
  $('.lbcap span', d)!.textContent = lb.vid ? lb.cap : (lb.cap || lb.imgs[lb.i].alt);
}

function renderLb() {
  const d = lbEl(); if (!d || !lb) return;
  const stage = $('.lbstage', d)!; const yt = $<HTMLAnchorElement>('.lbyt', d)!;
  $$('.lbn', d).forEach((b) => { b.hidden = lb!.imgs.length < 2; });
  syncLbText();
  if (lb.vid) {
    yt.hidden = false; yt.href = 'https://www.youtube.com/watch?v=' + lb.vid;
    const w = document.createElement('div'); w.className = 'lbvid';
    const f = document.createElement('iframe');
    f.src = `https://www.youtube-nocookie.com/embed/${lb.vid}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
    f.title = lb.cap || 'Video';
    f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin';
    w.appendChild(f); stage.replaceChildren(w); track = null;
    d.setAttribute('aria-label', 'Video player');
    return;
  }
  yt.hidden = true;
  d.setAttribute('aria-label', 'Image viewer');
  track = document.createElement('div'); track.className = 'lbtrack lbin'; tx = ty = 0;
  stage.replaceChildren(track);
  fillTrack();
}

let tx = 0, ty = 0, goal = 0; // where the track is, and where a running glide ends
const setTrack = (x: number, y = 0) => {
  tx = x; ty = y;
  if (track) track.style.transform = `translate3d(${x}px, ${y}px, 0)`;
};

/** Animate the track to `to` px, then run `done`. Works with reduced motion too.
    A late frame holds the slide back instead of skipping part of it: the first
    paint of a big image can stall, and most of the distance is covered early. */
function glide(to: number, ms: number, done?: () => void, wait?: Promise<unknown>) {
  if (!track) return;
  track.classList.remove('lbin');
  let fired = false, raf = 0, timer = 0;
  const end = () => {
    if (fired) return;
    fired = true; settling = null; cancelAnimationFrame(raf); clearTimeout(timer);
    setTrack(to); done?.();
  };
  settling = end; goal = to;
  if (reduce() || !ms) { end(); return; }
  const x0 = tx, y0 = ty; let run = 0, last = 0;
  const frame = (now: number) => {
    if (fired) return;
    if (last) run += Math.min(now - last, 34);
    last = now;
    const k = 1 - (1 - Math.min(1, run / ms)) ** 3;
    if (k >= 1) { end(); return; }
    setTrack(x0 + (to - x0) * k, y0 * (1 - k));
    raf = requestAnimationFrame(frame);
  };
  const go = () => { if (!fired) raf = requestAnimationFrame(frame); };
  if (wait) Promise.race([wait, new Promise((ok) => setTimeout(ok, 200))]).then(go); else go();
  timer = window.setTimeout(end, ms + 500); // frames stop in a hidden tab
}

function openLb(state: NonNullable<typeof lb>) {
  const d = lbEl(); if (!d) return;
  lb = state;
  renderLb();
  d.hidden = false;
  document.documentElement.classList.add('lb-open');
  requestAnimationFrame(() => d.focus());
}

function closeLb() {
  const d = lbEl(); if (!d || !lb) return;
  settling?.();
  z = { s: 1, x: 0, y: 0 }; pts.clear(); mode = ''; d.classList.remove('zoomed');
  const { opener, i, vid } = lb; lb = null; track = null;
  d.hidden = true;
  $('.lbstage', d)!.replaceChildren();
  document.documentElement.classList.remove('lb-open');
  let target: HTMLElement = opener;
  const trk = !vid && opener.closest('figure')?.querySelector<HTMLElement>('.trk');
  if (trk) {
    const sl = $$('.sl', trk)[i];
    if (sl) { trk.scrollTo({ left: sl.offsetLeft - trk.offsetLeft, behavior: 'auto' }); target = $('.zm', sl) ?? opener; }
  }
  target.focus({ preventScroll: true });
}

/** Reuse a slot for another picture; re-setting the same one would decode it again. */
function swap(el: HTMLElement, src: string) {
  const img = el.querySelector('img')!;
  if (img.getAttribute('src') !== src) { img.src = src; ready(img); }
}

/** Slide one image along. `from` is where a drag left the track. */
function stepLb(dir: number, from = 0, ms = 380) {
  if (!lb || lb.imgs.length < 2 || !track) return;
  // Pressed again mid-slide: finish the bookkeeping, but carry on from here.
  const carry = settling ? tx - goal : 0;
  settling?.();
  resetZoom();
  const n = lb.imgs.length;
  const w = track.clientWidth + GAP;
  setTrack(from || Math.max(-w, Math.min(w, carry)));
  lb.i = (lb.i + dir + n) % n;
  syncLbText();
  const coming = track.children[dir > 0 ? 2 : 0].querySelector('img')!;
  glide(-dir * w, ms, () => {
    if (!lb || !track) return;
    // Rotate the slots instead of reloading: the visible image stays in place.
    const slots = [...track.children] as HTMLElement[];
    const at = (k: number) => lb!.imgs[(k + n) % n];
    if (dir > 0) { const first = slots[0]; swap(first, at(lb.i + 1).src); track.appendChild(first); }
    else { const last = slots[slots.length - 1]; swap(last, at(lb.i - 1).src); track.prepend(last); }
    ([...track.children] as HTMLElement[]).forEach((el, k) => {
      const pos = k - 1, img = el.querySelector('img')!;
      el.style.transform = `translateX(calc(${pos * 100}% + ${pos * GAP}px))`;
      img.alt = pos === 0 ? at(lb!.i).alt : '';
      if (pos === 0) el.removeAttribute('aria-hidden'); else el.setAttribute('aria-hidden', 'true');
    });
    setTrack(0);
  }, from ? undefined : ready(coming));
}

function zoom(b: HTMLElement) {
  const fig = b.closest('figure') ?? b.parentElement!;
  const zs = $$('.zm', fig);
  const imgs = zs.map((z) => {
    const im = $<HTMLImageElement>('img', z);
    return { src: z.dataset.full || im?.currentSrc || im?.src || '', alt: im?.alt || '' };
  });
  const fc = $('figcaption > span', fig) ?? $('figcaption', fig);
  openLb({ imgs, i: Math.max(0, zs.indexOf(b)), cap: fc?.textContent?.trim() ?? '', opener: b });
}

/** Touch: the track follows the finger; swipe sideways to step, down to close. */
let swiped = false;
function lbSwipe(e: PointerEvent) {
  if (!lb || lb.vid || !track || e.pointerType === 'mouse' || !e.isPrimary) return;
  settling?.();
  const x0 = e.clientX, y0 = e.clientY;
  const multi = lb.imgs.length > 1;
  const stage = track.parentElement!;
  let dx = 0, dy = 0, axis: '' | 'x' | 'y' = '', raf = 0;
  let vx = 0, lx = x0, lt = performance.now();
  const paint = () => {
    raf = 0;
    if (axis === 'x') setTrack(multi ? dx : dx * 0.25);
    else { const y = Math.max(0, dy); setTrack(0, y); stage.style.opacity = String(1 - Math.min(y, 320) / 520); }
  };
  const mv = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return;
    if (pts.size > 1 || z.s > 1) { // a pinch took over
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      if (raf) cancelAnimationFrame(raf);
      setTrack(0); stage.style.opacity = '';
      return;
    }
    dx = ev.clientX - x0; dy = ev.clientY - y0;
    const now = performance.now(); vx = 0.7 * ((ev.clientX - lx) / Math.max(1, now - lt)) + 0.3 * vx; lx = ev.clientX; lt = now;
    if (!axis) { if (Math.hypot(dx, dy) < 8) return; axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'; track?.classList.remove('lbin'); }
    if (!raf) raf = requestAnimationFrame(paint);
  };
  const up = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return;
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    if (raf) cancelAnimationFrame(raf);
    if (!axis || !track) return;
    swiped = true; setTimeout(() => { swiped = false; }, 350);
    const ok = ev.type === 'pointerup';
    if (axis === 'x') {
      const w = track.clientWidth + GAP;
      if (multi && ok && (Math.abs(dx) > w * 0.2 || Math.abs(vx) > 0.4) && Math.sign(dx) === Math.sign(vx || dx)) {
        // Finish at the finger's speed: shorter slide when flicked fast.
        const left = w - Math.abs(dx);
        const ms = Math.max(160, Math.min(380, left / Math.max(Math.abs(vx), 1.2)));
        stepLb(dx < 0 ? 1 : -1, dx, ms);
      } else glide(0, 300);
      return;
    }
    if (ok && dy > 110) { closeLb(); stage.style.opacity = ''; return; }
    stage.style.transition = 'opacity .3s ease'; stage.style.opacity = '';
    glide(0, 300, () => { stage.style.transition = ''; });
  };
  addEventListener('pointermove', mv, { passive: true }); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}

/* Zoom: pinch, double-tap (touch), click (mouse), ctrl/trackpad wheel and +/-.
   Only the current image scales; the page itself never zooms. */
const ZMAX = 5, ZTAP = 2.5;
let z = { s: 1, x: 0, y: 0 };
const pts = new Map<number, { x: number; y: number }>();
let mode: '' | 'pinch' | 'pan' = '';
let g = { d0: 1, s0: 1, qx: 0, qy: 0, px: 0, py: 0, x0: 0, y0: 0 };
let tap = { t: 0, x: 0, y: 0 }, moved = false, multiTouch = false, zraf = 0, lastType = '';

const curImg = () => track?.querySelector<HTMLImageElement>('.lbslot:not([aria-hidden]) .lbimg') ?? null;
function lim(img: HTMLElement, s: number) {
  const st = track!.parentElement!;
  return { bx: Math.max(0, (img.offsetWidth * s - st.clientWidth) / 2), by: Math.max(0, (img.offsetHeight * s - st.clientHeight) / 2) };
}
function fit(img: HTMLElement, n: typeof z) {
  const s = Math.max(1, Math.min(ZMAX, n.s)); const { bx, by } = lim(img, s);
  return s === 1 ? { s: 1, x: 0, y: 0 } : { s, x: Math.max(-bx, Math.min(bx, n.x)), y: Math.max(-by, Math.min(by, n.y)) };
}
function setZoom(n: typeof z, ms = 0) {
  const img = curImg(); if (!img) return;
  z = n;
  img.style.transition = ms && !reduce() ? `transform ${ms}ms cubic-bezier(.2,.8,.2,1)` : 'none';
  img.style.transform = n.s === 1 && !n.x && !n.y ? '' : `translate3d(${n.x}px, ${n.y}px, 0) scale(${n.s})`;
  lbEl()?.classList.toggle('zoomed', n.s > 1.01);
}
function resetZoom(ms = 0) { if (z.s !== 1 || z.x || z.y) setZoom({ s: 1, x: 0, y: 0 }, ms); }
// Scale to `s` keeping the image point under (px, py) fixed on screen.
function zoomAt(s: number, px: number, py: number, ms = 0, clamp = true) {
  const img = curImg(); if (!img) return;
  const r = img.getBoundingClientRect();
  const cx = r.left + r.width / 2 - z.x, cy = r.top + r.height / 2 - z.y;
  const qx = (px - cx - z.x) / z.s, qy = (py - cy - z.y) / z.s;
  const n = { s, x: px - cx - s * qx, y: py - cy - s * qy };
  setZoom(clamp ? fit(img, n) : n, ms);
}
function toggleZoom(px: number, py: number) {
  if (z.s > 1.01) setZoom({ s: 1, x: 0, y: 0 }, 300); else zoomAt(ZTAP, px, py, 300);
}
const mid = () => { const [a, b] = [...pts.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };

function zDown(e: PointerEvent) {
  if (!lb || lb.vid || !track) return false;
  lastType = e.pointerType;
  if (e.pointerType === 'mouse') {
    if (e.button !== 0 || z.s <= 1.01 || !(e.target as HTMLElement).closest('.lbimg')) return false;
    e.preventDefault();
  }
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pts.size === 1) { moved = false; multiTouch = false; g.px = e.clientX; g.py = e.clientY; }
  if (pts.size === 2) {
    multiTouch = true; mode = 'pinch';
    const m = mid(), img = curImg(); if (!img) return true;
    const r = img.getBoundingClientRect();
    const cx = r.left + r.width / 2 - z.x, cy = r.top + r.height / 2 - z.y;
    g = { ...g, d0: m.d, s0: z.s, qx: (m.x - cx - z.x) / z.s, qy: (m.y - cy - z.y) / z.s };
    return true;
  }
  if (pts.size === 1 && z.s > 1.01) { mode = 'pan'; g.x0 = z.x; g.y0 = z.y; return true; }
  return false; // let the swipe handle it
}
addEventListener('pointermove', (e) => {
  const p = pts.get(e.pointerId); if (!p) return;
  p.x = e.clientX; p.y = e.clientY;
  if (Math.hypot(e.clientX - g.px, e.clientY - g.py) > 10) moved = true;
  if (!mode || zraf) return;
  zraf = requestAnimationFrame(() => {
    zraf = 0; const img = curImg(); if (!img || !mode) return;
    if (mode === 'pinch' && pts.size >= 2) {
      const m = mid();
      const s = Math.max(0.8, Math.min(ZMAX * 1.25, g.s0 * (m.d / g.d0)));
      const r = img.getBoundingClientRect();
      const cx = r.left + r.width / 2 - z.x, cy = r.top + r.height / 2 - z.y;
      setZoom({ s, x: m.x - cx - s * g.qx, y: m.y - cy - s * g.qy });
    } else if (mode === 'pan') {
      const q = [...pts.values()][0];
      const { bx, by } = lim(img, z.s);
      const rub = (v: number, b: number) => (v > b ? b + (v - b) * 0.35 : v < -b ? -b + (v + b) * 0.35 : v);
      setZoom({ s: z.s, x: rub(g.x0 + q.x - g.px, bx), y: rub(g.y0 + q.y - g.py, by) });
    }
  });
}, { passive: true });
function zUp(e: PointerEvent) {
  if (!pts.has(e.pointerId)) return;
  pts.delete(e.pointerId);
  const img = curImg();
  if (mode === 'pinch' && pts.size === 1) {
    // One finger left: carry on panning from where it is.
    const q = [...pts.values()][0]; mode = 'pan'; g.px = q.x; g.py = q.y; g.x0 = z.x; g.y0 = z.y; return;
  }
  if (pts.size) return;
  const was = mode; mode = '';
  if (zraf) { cancelAnimationFrame(zraf); zraf = 0; }
  if (was && img) setZoom(fit(img, z), 260);
  if (moved || multiTouch) { swiped = true; setTimeout(() => { swiped = false; }, 350); return; }
  // Double tap on the image (touch / pen).
  if (e.pointerType === 'mouse' || e.type !== 'pointerup' || !(e.target as HTMLElement).closest?.('.lbimg')) return;
  const now = performance.now();
  if (now - tap.t < 320 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 32) {
    tap.t = 0; toggleZoom(e.clientX, e.clientY);
    swiped = true; setTimeout(() => { swiped = false; }, 350);
  } else tap = { t: now, x: e.clientX, y: e.clientY };
}
addEventListener('pointerup', zUp); addEventListener('pointercancel', zUp);
// Trackpad pinch and ctrl+wheel zoom the image; plain wheel pans it while zoomed.
addEventListener('wheel', (e) => {
  if (!lb || lb.vid || !track || !(e.target as HTMLElement).closest?.('.lbstage')) return;
  const img = curImg(); if (!img) return;
  if (e.ctrlKey) { e.preventDefault(); zoomAt(z.s * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY); return; }
  if (z.s > 1.01) { e.preventDefault(); setZoom(fit(img, { s: z.s, x: z.x - e.deltaX, y: z.y - e.deltaY })); }
}, { passive: false });
// iOS Safari: stop its own page pinch while the viewer is open.
['gesturestart', 'gesturechange'].forEach((t) => addEventListener(t, (e) => { if (lb) e.preventDefault(); }, { passive: false } as AddEventListenerOptions));
addEventListener('resize', () => { if (lb) resetZoom(); });

/* ---------------------------------------------------------------- carousels */
let dragMoved = false;

function slideXs(t: HTMLElement) {
  const max = t.scrollWidth - t.clientWidth;
  return { max, xs: $$('.sl', t).map((x) => Math.min(max, x.offsetLeft - t.offsetLeft)) };
}

function carStep(car: HTMLElement, d: number) {
  const t = $('.trk', car); if (!t) return;
  const { xs, max } = slideXs(t); const cur = t.scrollLeft;
  let to = d > 0 ? xs.find((x) => x > cur + 4) : [...xs].reverse().find((x) => x < cur - 4);
  if (to === undefined) to = d > 0 ? 0 : max;
  t.scrollTo({ left: to, behavior: reduce() ? 'auto' : 'smooth' });
}

function dragStart(e: PointerEvent, t: HTMLElement) {
  if (e.pointerType !== 'mouse' || e.button !== 0) return;
  if (t.scrollWidth <= t.clientWidth + 1) return;
  e.preventDefault();
  const x0 = e.clientX, s0 = t.scrollLeft;
  let lx = x0, lt = performance.now(), v = 0, moved = false, raf = 0, nx = s0;
  const mv = (ev: PointerEvent) => {
    const dx = ev.clientX - x0;
    if (!moved) { if (Math.abs(dx) < 5) return; moved = true; t.classList.add('drag'); }
    const now = performance.now();
    v = 0.8 * ((ev.clientX - lx) / Math.max(1, now - lt)) + 0.2 * v; lx = ev.clientX; lt = now;
    nx = s0 - dx;
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; t.scrollLeft = nx; });
  };
  const up = () => {
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    if (raf) cancelAnimationFrame(raf);
    if (!moved) return;
    t.scrollLeft = nx; dragMoved = true; setTimeout(() => { dragMoved = false; }, 0);
    const { xs, max } = slideXs(t);
    const goal = Math.max(0, Math.min(max, nx - v * 220));
    const to = xs.reduce((a, b) => (Math.abs(b - goal) < Math.abs(a - goal) ? b : a), 0);
    t.classList.remove('drag');
    t.scrollTo({ left: to, behavior: 'smooth' });
  };
  addEventListener('pointermove', mv, { passive: true }); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}

/* ---------------------------------------------------------------- copy email */
async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  }
}
export { copy };

function announce(msg: string) {
  let live = $('#ui-live');
  if (!live) { live = document.createElement('p'); live.id = 'ui-live'; live.className = 'sr'; live.setAttribute('aria-live', 'polite'); document.body.appendChild(live); }
  live.textContent = ''; setTimeout(() => { live!.textContent = msg; }, 30);
}
export { announce };

/* ---------------------------------------------------------------- filters */
/** Run `fn` in a view transition where each list row is tracked on its own:
    rows that stay glide (and resize) into place, the others fade. */
function morph(lis: HTMLElement[], fn: () => void) {
  lis.forEach((li, k) => { li.style.setProperty('view-transition-name', 'wr' + k); li.style.setProperty('view-transition-class', 'wr'); });
  const t = document.startViewTransition(fn);
  t.finished.finally(() => lis.forEach((li) => { li.style.removeProperty('view-transition-name'); li.style.removeProperty('view-transition-class'); }));
}

/* List or tiles for the work list; remembered per browser. */
function setView(btn: HTMLElement) {
  const doc = btn.closest('.doc') ?? document;
  const view = btn.dataset.view!; const wl = $('.wl', doc); if (!wl) return;
  if (btn.getAttribute('aria-pressed') === 'true') return;
  try { localStorage.setItem('workView', view); } catch { /* private mode */ }
  const apply = () => {
    wl.classList.toggle('tiles', view === 'tiles');
    $$('.vbtn', doc).forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
  };
  if (!reduce() && 'startViewTransition' in document) morph($$('.wl > li', doc).filter((li) => !li.hidden), apply); else apply();
}

function filter(chip: HTMLElement, sync = true) {
  const doc = chip.closest('.doc') ?? document;
  // Pressing the active filter again clears it.
  if (chip.getAttribute('aria-pressed') === 'true' && chip.dataset.tag !== 'All' && sync) chip = $('.fchip[data-tag="All"]', doc) ?? chip;
  const tag = chip.dataset.tag!;
  $$('.fchip', doc).forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
  let n = 0;
  const lis = $$('.wl > li', doc);
  const vt = sync && !reduce() && 'startViewTransition' in document;
  const apply = () => {
    n = 0;
    lis.forEach((li) => {
      const on = tag === 'All' || (li.dataset.tags ?? '').split('|').includes(tag);
      if (!vt && on && li.hidden && !reduce()) { li.classList.remove('rise'); void li.offsetWidth; li.classList.add('rise'); }
      li.hidden = !on; if (on) n++;
    });
  };
  if (vt) morph(lis, apply); else apply();
  // Keep the filter in the address so refresh, Back and shared links keep it.
  if (sync && !chip.closest('#ps') && location.pathname.startsWith('/work')) {
    const u = new URL(location.href);
    if (tag === 'All') u.searchParams.delete('tag'); else u.searchParams.set('tag', tag);
    history.replaceState(history.state, '', u);
  }
  // On the one-row phone rail, bring the chosen chip into view.
  const rail = chip.parentElement;
  if (rail && rail.scrollWidth > rail.clientWidth + 1) {
    const r = chip.getBoundingClientRect(), rr = rail.getBoundingClientRect();
    if (r.left < rr.left + 20 || r.right > rr.right - 28) rail.scrollBy({ left: r.left - rr.left - (rr.width - r.width) / 2, behavior: sync && !reduce() ? 'smooth' : 'auto' });
  }
  const st = $('.fstatus', doc);
  if (st) st.textContent = tag === 'All' ? `Showing all ${n} projects` : `Showing ${n} ${n === 1 ? 'project' : 'projects'} tagged ${tag}`;
}

/* ---------------------------------------------------------------- wiring */
document.addEventListener('click', (e) => {
  const el = e.target as HTMLElement;
  const d = lbEl();
  if (lb && d && !d.hidden) {
    if (swiped) return;
    if (el.closest('.lbclose')) { closeLb(); return; }
    if (el.closest('.lbp')) { stepLb(-1); return; }
    if (el.closest('.lbx')) { stepLb(1); return; }
    const im = el.closest<HTMLElement>('.lbimg');
    if (im && lastType === 'mouse') { const r = e as MouseEvent; toggleZoom(r.clientX, r.clientY); return; }
    if (el === d || el.classList.contains('lbstage') || el.classList.contains('lbcap')) closeLb();
    return;
  }
  const zm = el.closest<HTMLElement>('.zm');
  if (zm) { e.preventDefault(); if (!dragMoved) zoom(zm); return; }
  const xv = el.closest<HTMLAnchorElement>('a.xv[data-vid]');
  if (xv && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
    e.preventDefault();
    openLb({ imgs: [], i: 0, cap: xv.dataset.title || 'Video', vid: xv.dataset.vid, opener: xv });
    return;
  }
  const cb = el.closest<HTMLElement>('.cprev, .cnext');
  if (cb) { carStep(cb.closest('.car')!, cb.classList.contains('cnext') ? 1 : -1); return; }
  if (el.closest('.theme')) { toggleTheme(); return; }
  if (el.closest('.menuBtn')) { const m = $('#menu'); setMenu(!!m?.hidden); return; }
  if (el.closest('#menu a')) { setMenu(false); return; }
  const m = $('#menu');
  if (m && !m.hidden && !el.closest('#menu')) setMenu(false);
  const cp = el.closest<HTMLElement>('[data-copy-email]');
  if (cp) {
    copy(EMAIL).then(() => {
      cp.dataset.on = 'true'; cp.setAttribute('aria-label', 'Email copied'); cp.title = 'Email copied';
      announce('Email address copied');
      clearTimeout(Number(cp.dataset.t));
      cp.dataset.t = String(setTimeout(() => { cp.dataset.on = 'false'; cp.setAttribute('aria-label', 'Copy email address'); cp.title = 'Copy email address'; }, 1600));
    });
    return;
  }
  const fc = el.closest<HTMLElement>('.fchip');
  if (fc) { filter(fc); return; }
  const vb = el.closest<HTMLElement>('.vbtn');
  if (vb) setView(vb);
});

document.addEventListener('pointerdown', (e) => {
  if (lb && (e.target as HTMLElement).closest('.lbstage')) { if (!zDown(e)) lbSwipe(e); return; }
  const t = (e.target as HTMLElement).closest<HTMLElement>('.trk');
  if (t) dragStart(e, t);
});

document.addEventListener('keydown', (e) => {
  const d = lbEl();
  if (lb && d && !d.hidden) {
    if (e.key === 'Escape') { e.preventDefault(); closeLb(); }
    else if ((e.key === '+' || e.key === '=' || e.key === '-' || e.key === '0') && curImg()) {
      e.preventDefault();
      const r = lbEl()!.querySelector('.lbstage')!.getBoundingClientRect();
      const s = e.key === '0' ? 1 : e.key === '-' ? Math.max(1, z.s / 1.5) : Math.min(ZMAX, z.s * 1.5);
      zoomAt(s, r.left + r.width / 2, r.top + r.height / 2, 220);
    }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stepLb(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); stepLb(1); }
    else if (e.key === 'Tab') {
      // Keep focus inside the dialog.
      const f = $$('button:not([hidden]), a:not([hidden]), iframe', d).filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === d)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    return;
  }
  if (e.key === 'Escape') { const m = $('#menu'); if (m && !m.hidden) setMenu(false, true); return; }
  const t = (e.target as HTMLElement).closest?.('.trk');
  if (t && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    e.preventDefault(); carStep(t.closest('.car') as HTMLElement, e.key === 'ArrowRight' ? 1 : -1);
  }
});


syncTheme();
hydrate();
{ // Desktop pages scroll inside <main> (below the header). Keep the keyboard
  // working before anything is clicked, and restore the position on Back.
  const pg = document.querySelector<HTMLElement>('body.page > .pg');
  if (pg) {
    const inner = () => getComputedStyle(pg).overflowY === 'auto';
    // A scrolling region must be reachable by keyboard (Tab, then arrows).
    const sync = () => { if (inner()) pg.tabIndex = 0; else pg.removeAttribute('tabindex'); };
    sync(); matchMedia('(min-width: 900px)').addEventListener('change', sync);
    addEventListener('keydown', (e) => {
      const a = document.activeElement;
      if (!inner() || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || (a && a !== document.body)) return;
      if (lb) return;
      const h = pg.clientHeight - 48, line = 40;
      const by: Record<string, number> = { PageDown: h, PageUp: -h, ArrowDown: line, ArrowUp: -line, ' ': e.shiftKey ? -h : h };
      if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); pg.scrollTo({ top: e.key === 'Home' ? 0 : pg.scrollHeight, behavior: reduce() ? 'auto' : 'smooth' }); return; }
      if (by[e.key] === undefined) return;
      e.preventDefault(); pg.scrollBy({ top: by[e.key], behavior: reduce() ? 'auto' : 'smooth' });
    });
    const key = 'sc:' + location.pathname + location.search;
    try {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      const y = sessionStorage.getItem(key);
      if (y && nav?.type === 'back_forward') pg.scrollTop = Number(y);
    } catch { /* storage off */ }
    addEventListener('pagehide', () => { try { sessionStorage.setItem(key, String(pg.scrollTop)); } catch { /* storage off */ } });
  }
}
{ // Restore a filter from ?tag= on the work page.
  const tag = new URLSearchParams(location.search).get('tag');
  const chip = tag && [...document.querySelectorAll<HTMLElement>('.fchip')].find((c) => c.dataset.tag === tag);
  if (chip) filter(chip, false);
}
