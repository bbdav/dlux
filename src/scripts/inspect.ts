// Hold Option (Alt) and hover: Figma-style redlines for whatever is under the
// pointer. Box, padding, size, distance to the parent's edges, and the corner
// radius, with the maths when it is concentric with the container around it.
// Desktop pointers only; purely visual, so the overlay is hidden from assistive tech.

const fine = matchMedia('(hover: hover) and (pointer: fine)');
const BLUE = '#0D99FF', RED = '#F24822';

let on = false, spoiled = false, x = -1, y = -1, raf = 0;
let layer: HTMLDivElement | null = null;

const px = (v: string) => parseFloat(v) || 0;
const r1 = (n: number) => String(Math.round(n));

function radius(el: Element, w: number, h: number) {
  const v = getComputedStyle(el).borderTopLeftRadius.split(' ')[0];
  const n = v.endsWith('%') ? (parseFloat(v) / 100) * Math.min(w, h) : px(v);
  return Math.min(n, Math.min(w, h) / 2);
}

function layerName(el: Element) {
  const c = [...el.classList].filter((k) => !/^(astro-|on$|rise$)/.test(k))[0];
  return el.tagName.toLowerCase() + (c ? '.' + c : '');
}

/** The nearest ancestor that is visibly bigger, skipping same-size wrappers. */
function parentOf(el: Element, r: DOMRect) {
  let p = el.parentElement;
  while (p && p !== document.body) {
    const q = p.getBoundingClientRect();
    if (q.width > r.width + 0.5 || q.height > r.height + 0.5) return p;
    p = p.parentElement;
  }
  return null;
}

/** Climb out of icon internals and inline text to the box a designer would select. */
function pick(el: Element | null) {
  while (el && el.parentElement && el !== document.body) {
    if (el instanceof SVGElement) { el = el.closest('button, a') || el.ownerSVGElement?.parentElement || el.parentElement; if (el instanceof SVGElement) continue; }
    const d = getComputedStyle(el).display;
    if (d === 'inline' && !(el instanceof HTMLImageElement) && !el.matches('a, button')) { el = el.parentElement; continue; }
    if (d === 'contents') { el = el.parentElement; continue; }
    break;
  }
  return el;
}

function draw() {
  raf = 0;
  if (!on || !layer) return;
  const el = pick(document.elementFromPoint(x, y));
  if (!el || el === document.documentElement || el === document.body || layer.contains(el)) { layer.innerHTML = ''; return; }
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const vw = innerWidth, vh = innerHeight;
  const out: string[] = [];
  const box = (l: number, t: number, w: number, h: number, css: string) => out.push(`<i style="left:${l}px;top:${t}px;width:${Math.max(0, w)}px;height:${Math.max(0, h)}px;${css}"></i>`);
  const tag = (l: number, t: number, text: string, bg: string, cls = '') => out.push(`<b class="${cls}" style="left:${l}px;top:${t}px;background:${bg}">${text}</b>`);

  // Padding, shaded like Figma's.
  const [pt, pr, pb, pl] = [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(px);
  const [bt, br, bb, bl] = [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].map(px);
  const pad = `background:repeating-linear-gradient(-45deg,rgba(13,153,255,.22) 0 1px,rgba(13,153,255,.07) 1px 5px)`;
  if (pt) box(r.left + bl, r.top + bt, r.width - bl - br, pt, pad);
  if (pb) box(r.left + bl, r.bottom - bb - pb, r.width - bl - br, pb, pad);
  if (pl) box(r.left + bl, r.top + bt + pt, pl, r.height - bt - bb - pt - pb, pad);
  if (pr) box(r.right - br - pr, r.top + bt + pt, pr, r.height - bt - bb - pt - pb, pad);

  // Distances to the parent's inner edges.
  const p = parentOf(el, r);
  if (p) {
    const q = p.getBoundingClientRect(); const ps = getComputedStyle(p);
    const L = q.left + px(ps.borderLeftWidth), R = q.right - px(ps.borderRightWidth);
    const T = q.top + px(ps.borderTopWidth), B = q.bottom - px(ps.borderBottomWidth);
    box(q.left, q.top, q.width, q.height, `border:1px dashed ${RED};opacity:.55`);
    const cy = Math.min(Math.max(r.top + r.height / 2, 8), vh - 8);
    const cx = Math.min(Math.max(r.left + r.width / 2, 8), vw - 8);
    const hline = (a: number, b: number) => { if (b - a < 1) return; box(a, cy, b - a, 1, `background:${RED}`); tag((a + b) / 2, cy, r1(b - a), RED, 'c'); };
    const vline = (a: number, b: number) => { if (b - a < 1) return; box(cx, a, 1, b - a, `background:${RED}`); tag(cx, (a + b) / 2, r1(b - a), RED, 'c'); };
    hline(Math.max(L, 0), r.left); hline(r.right, Math.min(R, vw));
    vline(Math.max(T, 0), r.top); vline(r.bottom, Math.min(B, vh));
  }

  // The element itself, its name, radius and size.
  box(r.left, r.top, r.width, r.height, `border:1px solid ${BLUE}`);
  const rad = radius(el, r.width, r.height);
  let label = layerName(el);
  if (rad >= 0.5) {
    label += ` · r ${r1(rad)}`;
    for (let a = el.parentElement, k = 0; a && a !== document.body && k < 6; a = a.parentElement, k++) {
      const ar = a.getBoundingClientRect(); const ra = radius(a, ar.width, ar.height);
      if (ra < 0.5) continue;
      const as = getComputedStyle(a);
      const inset = Math.min(r.left - ar.left - px(as.borderLeftWidth), r.top - ar.top - px(as.borderTopWidth));
      if (inset > 0.5 && Math.abs(ra - inset - rad) < 0.75) label += ` = ${r1(ra)} − ${r1(inset)}`;
      break;
    }
  }
  tag(Math.max(r.left, 4), r.top > 24 ? r.top - 22 : r.bottom + 4, label, BLUE, 'n');
  const sy = r.bottom + 26 < vh ? r.bottom + 6 : Math.max(r.top - 26, 4);
  tag(r.left + r.width / 2, sy, `${r1(r.width)} × ${r1(r.height)}`, BLUE, 's');
  layer.innerHTML = out.join('');
  // Distance labels step aside from the name and size labels.
  const fixed = [...layer.querySelectorAll<HTMLElement>('b.n, b.s')].map((b) => b.getBoundingClientRect());
  layer.querySelectorAll<HTMLElement>('b.c').forEach((b) => {
    const k = b.getBoundingClientRect();
    const hit = fixed.find((f) => k.left < f.right && k.right > f.left && k.top < f.bottom && k.bottom > f.top);
    if (hit) b.style.left = `${hit.right + 4 + k.width / 2}px`;
  });
  // Keep labels inside the window.
  layer.querySelectorAll<HTMLElement>('b').forEach((b) => {
    const k = b.getBoundingClientRect();
    if (k.right > vw - 4) b.style.left = `${parseFloat(b.style.left) - (k.right - vw + 4)}px`;
    if (k.left < 4) b.style.left = `${parseFloat(b.style.left) + (4 - k.left)}px`;
  });
}

const queue = () => { if (!raf) raf = requestAnimationFrame(draw); };

function start() {
  if (on || spoiled || x < 0 || document.documentElement.classList.contains('lb-open')) return;
  on = true;
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'ins'; layer.setAttribute('aria-hidden', 'true');
    document.body.appendChild(layer);
  }
  layer.hidden = false;
  document.documentElement.classList.add('inspecting');
  hint?.remove(); hint = null;
  try { localStorage.setItem('insUsed', '1'); } catch { /* storage off */ }
  queue();
}
function end() {
  on = false;
  if (layer) { layer.hidden = true; layer.innerHTML = ''; }
  document.documentElement.classList.remove('inspecting');
}

let hint: HTMLElement | null = null;

if (fine.matches) {
  addEventListener('pointermove', (e) => { x = e.clientX; y = e.clientY; if (on) queue(); }, { passive: true });
  addEventListener('scroll', () => { if (on) queue(); }, { passive: true, capture: true });
  addEventListener('keydown', (e) => {
    if (e.key === 'Alt') { if (!e.repeat) start(); return; }
    // Option with another key is a shortcut or a special character: stand down until released.
    if (e.altKey) { spoiled = true; end(); }
  });
  addEventListener('keyup', (e) => {
    if (e.key !== 'Alt') return;
    if (on) e.preventDefault(); // keeps Alt from opening the menu bar on Windows
    spoiled = false; end();
  });
  addEventListener('blur', () => { spoiled = false; end(); });
  addEventListener('pointerdown', () => { if (on) queue(); });

  // A quiet hint, once, for people who haven't found it yet.
  let seen = false;
  try { seen = !!localStorage.getItem('insUsed') || !!sessionStorage.getItem('insHint'); } catch { seen = true; }
  if (!seen) {
    setTimeout(() => {
      if (on) return;
      try { sessionStorage.setItem('insHint', '1'); } catch { /* storage off */ }
      const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
      hint = document.createElement('div');
      hint.className = 'inshint'; hint.setAttribute('aria-hidden', 'true');
      hint.innerHTML = `Hold <kbd>${mac ? '⌥' : 'Alt'}</kbd> to inspect`;
      document.body.appendChild(hint);
      setTimeout(() => { hint?.classList.add('out'); setTimeout(() => { hint?.remove(); hint = null; }, 400); }, 7000);
    }, 3000);
  }
}

export {};
