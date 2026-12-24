/* Home screen only: the page as a frame on a design canvas. A cursor selects
   three elements, with rulers showing while it works, then parks beside the
   frame. Decorative: aria-hidden, no pointer events, sits behind the page. */
const body = document.body;
const entry = document.querySelector<HTMLElement>('#entry');
const inner = entry?.querySelector<HTMLElement>('.in');
const wide = matchMedia('(min-width: 1024px)');
const still = matchMedia('(prefers-reduced-motion: reduce)');
const STOPS = ['.hello h1', '.composer', '.sugs'];
const SEEN = 'canvas-seen';

if (entry && inner) {
  const fx = document.createElement('div');
  fx.className = 'cv'; fx.setAttribute('aria-hidden', 'true');
  fx.innerHTML = '<div class="cvd"></div><div class="cvf"><span>Home</span></div>'
    + '<div class="cvr x"><em></em><div></div></div><div class="cvr y"><em></em><div></div></div>'
    + '<div class="cvs"><i></i><i></i><i></i><i></i></div>'
    + '<div class="cvc"><svg width="20" height="20" viewBox="0 0 20 20"><path d="M2 2l15 5.6-6.6 2.8L7.6 17z" stroke-width="1.5" stroke-linejoin="round"/></svg><b>David</b></div>';
  body.prepend(fx);
  const el = (s: string) => fx.querySelector<HTMLElement>(s)!;
  const frame = el('.cvf'), sel = el('.cvs'), cur = el('.cvc'), rx = el('.x'), ry = el('.y');
  const box = (n: HTMLElement, l: number, t: number, w: number, h: number) =>
    Object.assign(n.style, { left: l + 'px', top: t + 'px', width: w + 'px', height: h + 'px' });
  const move = (x: number, y: number) => { cur.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`; };

  let f = { l: 0, t: 0, r: 0, b: 0 }, top = 0;
  let timer = 0, playing = false, parked = false;
  const home = () => wide.matches && !body.classList.contains('active') && !body.classList.contains('has-pane');
  const later = (fn: () => void, ms: number) => { timer = window.setTimeout(fn, ms); };

  const ticks = (n: HTMLElement, from: number, to: number, side: 'left' | 'top') => {
    let h = '';
    for (let v = Math.ceil((from + 30) / 100) * 100; v < to; v += 100) h += `<span style="${side}:${v - from}px">${v}</span>`;
    n.querySelector('div')!.innerHTML = h;
  };

  /** Place the frame around the content; short windows drop
      the outline only. False when the content itself has to scroll. */
  function layout() {
    if (!home() || entry!.scrollHeight > entry!.clientHeight + 1) return false;
    const c = inner!.getBoundingClientRect(); top = entry!.getBoundingClientRect().top;
    const room = Math.min(32, c.top - top - 44, innerHeight - c.bottom - 12), pad = Math.max(0, room);
    frame.hidden = room < 14;
    f = { l: c.left - 40, t: c.top - pad, r: c.right + 40, b: c.bottom + pad };
    box(frame, f.l, f.t, f.r - f.l, f.b - f.t);
    el('.cvd').style.top = rx.style.top = top + 'px'; ry.style.top = top + 18 + 'px';
    ticks(rx, 0, innerWidth, 'left'); ticks(ry, top + 18, innerHeight, 'top');
    if (parked) move(f.r + 28, f.b - 90);
    return true;
  }

  function park() {
    clearTimeout(timer); playing = false; parked = true;
    fx.classList.remove('rule'); sel.classList.remove('on');
    move(f.r + 28, f.b - 90);
  }

  function play() {
    playing = true; move(f.r + 110, f.t + 60);
    let k = 0;
    const next = () => {
      const t = STOPS[k++] && inner!.querySelector(STOPS[k - 1]);
      if (!t) { park(); return; }
      const r = t.getBoundingClientRect();
      move(r.right + 10, r.bottom + 4);
      later(() => { // the "click": selection and rulers appear together
        box(sel, r.left - 7, r.top - 5, r.width + 14, r.height + 10);
        Object.assign(rx.querySelector('em')!.style, { left: r.left + 'px', width: r.width + 'px' });
        Object.assign(ry.querySelector('em')!.style, { top: r.top - top - 18 + 'px', height: r.height + 'px' });
        sel.classList.add('on'); fx.classList.add('rule');
        later(() => { sel.classList.remove('on'); later(next, 250); }, 1300);
      }, 750);
    };
    later(next, 700);
  }

  let shown = false, raf = 0;
  function sync() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const ok = layout();
      fx.classList.toggle('show', ok);
      if (!ok) { if (playing) park(); return; }
      if (playing && shown) park(); // the layout moved under the cursor
      if (shown) return;
      shown = true;
      let seen = false;
      try { seen = !!sessionStorage.getItem(SEEN); sessionStorage.setItem(SEEN, '1'); } catch { /* storage off */ }
      if (seen || still.matches) park(); else play();
    });
  }

  const stop = () => { if (playing) park(); };
  for (const t of ['pointerdown', 'keydown', 'wheel']) addEventListener(t, stop, { passive: true });
  // Typing: the cursor bows out for good.
  entry.querySelector('input')?.addEventListener('input', () => { stop(); cur.classList.add('gone'); }, { once: true });

  document.fonts.ready.then(() => {
    sync();
    addEventListener('resize', sync);
    new MutationObserver(() => {
      if (!home()) { stop(); fx.classList.remove('show'); } else setTimeout(sync, 460); // after the panel closes
    }).observe(body, { attributes: true, attributeFilter: ['class'] });
  });
}

export {};
