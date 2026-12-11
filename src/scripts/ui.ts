// Shared page behaviour: theme, menu, lightbox, carousels, copy email, filters.
// Everything is delegated from document so it also works for content the chat
// page injects into its side pane.

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<T>(s)];
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// The address is assembled at runtime so it is not sitting in the HTML for scrapers.
const EMAIL = ['contact', 'dlux.ca'].join('@');

/** Fill in obfuscated email text and mailto links inside `root`. */
export function hydrate(root: ParentNode = document) {
  $$('.em', root).forEach((el) => { el.textContent = EMAIL; });
  $$<HTMLAnchorElement>('a[data-mail]', root).forEach((a) => { a.href = 'mailto:' + EMAIL; });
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

function slot(s: Shot, pos: number, current = false) {
  const el = document.createElement('div');
  el.className = 'lbslot';
  el.style.transform = `translateX(calc(${pos * 100}% + ${pos * GAP}px))`;
  if (!current) el.setAttribute('aria-hidden', 'true');
  const img = document.createElement('img');
  img.className = 'lbimg'; img.decoding = 'async'; img.draggable = false;
  img.src = s.src; img.alt = current ? s.alt : '';
  el.appendChild(img);
  return el;
}

function fillTrack() {
  if (!lb || !track) return;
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
  track = document.createElement('div'); track.className = 'lbtrack lbin';
  stage.replaceChildren(track);
  fillTrack();
}

const setTrack = (x: number, y = 0, ms = 0) => {
  if (!track) return;
  track.style.transition = ms ? `transform ${ms}ms cubic-bezier(.2,.8,.2,1), opacity ${ms}ms ease` : 'none';
  track.style.transform = `translate3d(${x}px, ${y}px, 0)`;
};

/** Animate the track to `to` px, then run `done`. Works with reduced motion too. */
function glide(to: number, ms: number, done?: () => void) {
  if (!track) return;
  const t = track;
  track.classList.remove('lbin');
  if (reduce()) ms = 0;
  let fired = false;
  const end = () => { if (fired) return; fired = true; settling = null; t.removeEventListener('transitionend', onEnd); done?.(); };
  const onEnd = (e: TransitionEvent) => { if (e.target === t && e.propertyName === 'transform') end(); };
  settling = end;
  if (!ms) { setTrack(to); end(); return; }
  t.addEventListener('transitionend', onEnd);
  requestAnimationFrame(() => setTrack(to, 0, ms));
  setTimeout(end, ms + 80);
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

/** Slide one image along. `from` is where a drag left the track. */
function stepLb(dir: number, from = 0, ms = 380) {
  if (!lb || lb.imgs.length < 2 || !track) return;
  settling?.(); // finish any slide in progress first
  const n = lb.imgs.length;
  const w = track.clientWidth + GAP;
  if (from) setTrack(from);
  lb.i = (lb.i + dir + n) % n;
  syncLbText();
  glide(-dir * w, ms, () => {
    if (!lb || !track) return;
    // Rotate the slots instead of reloading: the visible image stays in place.
    const slots = [...track.children] as HTMLElement[];
    const at = (k: number) => lb!.imgs[(k + n) % n];
    if (dir > 0) { const first = slots[0]; first.querySelector('img')!.src = at(lb.i + 1).src; track.appendChild(first); }
    else { const last = slots[slots.length - 1]; last.querySelector('img')!.src = at(lb.i - 1).src; track.prepend(last); }
    ([...track.children] as HTMLElement[]).forEach((el, k) => {
      const pos = k - 1, img = el.querySelector('img')!;
      el.style.transform = `translateX(calc(${pos * 100}% + ${pos * GAP}px))`;
      img.alt = pos === 0 ? at(lb!.i).alt : '';
      if (pos === 0) el.removeAttribute('aria-hidden'); else el.setAttribute('aria-hidden', 'true');
    });
    setTrack(0);
  });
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
function filter(chip: HTMLElement) {
  const doc = chip.closest('.doc') ?? document;
  const tag = chip.dataset.tag!;
  $$('.fchip', doc).forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
  let n = 0;
  $$('.wl > li', doc).forEach((li) => {
    const on = tag === 'All' || (li.dataset.tags ?? '').split('|').includes(tag);
    li.hidden = !on; if (on) n++;
  });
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
  if (fc) filter(fc);
});

document.addEventListener('pointerdown', (e) => {
  if (lb && (e.target as HTMLElement).closest('.lbstage')) { lbSwipe(e); return; }
  const t = (e.target as HTMLElement).closest<HTMLElement>('.trk');
  if (t) dragStart(e, t);
});

document.addEventListener('keydown', (e) => {
  const d = lbEl();
  if (lb && d && !d.hidden) {
    if (e.key === 'Escape') { e.preventDefault(); closeLb(); }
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
