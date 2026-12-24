// The home page: a scripted, grounded chat about David's work, plus a reading
// pane that loads the real pages (/work/…, /about/ …) beside the conversation.
import icons from '../data/icons.json';
import spin from '../data/spin.svg?raw';
import { hydrate, copy, announce } from './ui';
import { makeRouter, NOT_FOUND } from './route';

type Answer = { label: string; q: string; a: string; reads: string[][]; f: number[]; panel: string; pages?: string[]; fx?: 'logo' | 'pop' | 'space' | 'comic' };
type Case = { title: string; client: string; year: string; thumb: string; i: number };
type Data = { answers: Answer[]; chips: Record<string, string>; order: string[]; cases: Record<string, Case> };
type Seg = { w: string } | { c: string; post: string };
type Turn = {
  i: number; asked: string; segs: Seg[]; order: string[];
  phase: 'reading' | 'streaming' | 'stopped' | 'done';
  follow: number[];
  shown: number; readStep: number;
  el: HTMLElement; amsg: HTMLElement; ans: HTMLElement; reads: HTMLElement;
  fxAt?: number; fxHold?: boolean;
  ai?: boolean; saved?: boolean;
};

const D: Data = JSON.parse(document.getElementById('chat-data')!.textContent!);
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s)!;
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll<T>(s)];
const I = (n: keyof typeof icons, size = 16) => (icons[n] as string).replace('width="16" height="16"', `width="${size}" height="${size}"`);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wide = () => matchMedia('(min-width: 900px)').matches;

const body = document.body;
const entry = $('#entry'), cs = $('#cs'), thread = $('#thread'), dock = $('#dock');
const pane = $('#pane'), ps = $('#ps');
const ask1 = $<HTMLInputElement>('#ask'), ask2 = $<HTMLInputElement>('#ask2');
const dnote = $('#dnote'), live = $('#live');
const HOME_TITLE = document.title;
const NAV: Record<string, string> = { work: 'All work', about: 'About', resume: 'Résumé', contact: 'Contact' };
// Site pages an answer can point to, shown as cards beside the case studies.
const PAGES: Record<string, { t: string; m: string; i: keyof typeof icons }> = {
  about: { t: 'About me', m: 'Background, how I work, AI, research and references', i: 'doc' },
  resume: { t: 'Résumé', m: 'Experience since 2012 and education', i: 'doc' },
  work: { t: 'All work', m: 'Eight case studies, filterable by kind', i: 'panel' },
  contact: { t: 'Contact', m: 'Email, LinkedIn, Toptal and where I’m based', i: 'mail' },
};

let turns: Turn[] = [];
let timers: number[] = [];
let iv = 0;
let pane_key = '';
// The suggestion the placeholder is showing.
let preset = '';

/* ---------------------------------------------------------------- routing a typed question */
const route = makeRouter(D.answers, Object.keys(D.chips).map(Number));

function parse(a: string) {
  const segs: Seg[] = []; const order: string[] = [];
  a.split(' ').forEach((tok) => {
    const m = tok.match(/^(.*?)\[\[([a-z0-9-]+)\]\](.*)$/);
    if (!m || !D.cases[m[2]]) { segs.push({ w: tok + ' ' }); return; }
    if (m[1]) segs.push({ w: m[1] });
    if (!order.includes(m[2])) order.push(m[2]);
    segs.push({ c: m[2], post: m[3] + ' ' });
  });
  return { segs, order };
}

/* ---------------------------------------------------------------- rendering */
const caseUrl = (slug: string) => `/work/${slug}/`;
const last = () => turns[turns.length - 1];
const busy = () => !!last() && (last().phase === 'reading' || last().phase === 'streaming');

/* Scrolling: an eased follow toward whatever was just revealed, instead of
   snapping to the bottom on every word. A user scrolling up turns it off. */
let want = -1, raf = 0, auto = true;
function tick() {
  raf = 0; if (want < 0) return;
  const d = want - cs.scrollTop;
  if (Math.abs(d) < 1) { cs.scrollTop = want; want = -1; return; }
  cs.scrollTop += Math.sign(d) * Math.max(1, Math.abs(d) * 0.16);
  raf = requestAnimationFrame(tick);
}
function glideTo(y: number) {
  want = Math.max(0, Math.min(y, cs.scrollHeight - cs.clientHeight));
  if (reduce()) { cs.scrollTop = want; want = -1; return; }
  if (!raf) raf = requestAnimationFrame(tick);
}
// Bring `anchor`'s bottom into view, never scrolling `top` above the fold.
function keep(anchor: Element | null | undefined, top?: Element) {
  if (!auto || !anchor || cs.hidden) return;
  const cr = cs.getBoundingClientRect();
  let over = anchor.getBoundingClientRect().bottom - (cr.bottom - 24);
  if (top) over = Math.min(over, top.getBoundingClientRect().top - cr.top - 16);
  if (over > 1) glideTo(cs.scrollTop + over);
}
const halt = () => { auto = false; want = -1; };
cs.addEventListener('wheel', (e) => { if (e.deltaY < 0) halt(); }, { passive: true });
cs.addEventListener('touchmove', halt, { passive: true });
cs.addEventListener('keydown', (e) => { if (['ArrowUp', 'PageUp', 'Home'].includes(e.key)) halt(); });

function syncComposer() {
  const b = busy();
  body.classList.toggle('busy', b);
  [ask1, ask2].forEach((inp) => {
    const btn = inp.form!.querySelector<HTMLButtonElement>('.send')!;
    btn.dataset.off = b || inp.value.trim() ? 'false' : 'true';
    btn.setAttribute('aria-label', b ? 'Stop the answer' : 'Send question');
  });
  dnote.textContent = b ? 'Answering from my case studies…' : 'Answers come only from my case studies, résumé and references';
}

function renderReads(t: Turn) {
  const d = D.answers[t.i]; const nr = d.reads.length;
  if (!nr) { t.reads.innerHTML = ''; return; }
  if (t.phase === 'reading') {
    // Update rows in place so earlier ones don't replay their entrance.
    t.reads.className = 'rlist';
    const rows = t.reads.children;
    for (let j = 0; j < Math.min(nr, t.readStep + 1); j++) {
      const done = j < t.readStep, r = d.reads[j];
      const inner = `${done ? I('check', 14) : spin}<span class="${done ? '' : 'shim'}">${esc(done ? r[0] : 'Reading')} ${esc(r[1])}</span>`;
      if (!rows[j]) t.reads.insertAdjacentHTML('beforeend', `<div class="rl rise" data-done="${done}">${inner}</div>`);
      else if (done && (rows[j] as HTMLElement).dataset.done !== 'true') { (rows[j] as HTMLElement).dataset.done = 'true'; rows[j].innerHTML = inner; }
    }
    return;
  }
  if (t.reads.dataset.done) return;
  t.reads.dataset.done = '1';
  const h0 = t.reads.offsetHeight;
  t.reads.className = 'rsrc';
  const label = d.reads[0][0] === 'Searched' ? 'Searched my writing' : `Read ${nr} ${nr === 1 ? 'source' : 'sources'}`;
  const id = 'rl' + Math.random().toString(36).slice(2, 8);
  t.reads.innerHTML = `<button class="srcs" type="button" aria-expanded="false" aria-controls="${id}">${I('doc', 14)}${label}<span class="cv">${I('chevD', 14)}</span></button>
    <div class="rlist" id="${id}" hidden>${d.reads.map((r) => `<div class="rl">${I('check', 14)}<span>${esc(r[0])} <span class="rw">${esc(r[1])}</span> · ${esc(r[2] || '—')}</span></div>`).join('')}</div>`;
  // Fold the list into the summary button instead of snapping shut.
  const h1 = t.reads.offsetHeight;
  if (!reduce() && h0 > h1 && t.reads.animate) {
    t.reads.animate([{ height: h0 + 'px', overflow: 'hidden' }, { height: h1 + 'px', overflow: 'hidden' }], { duration: 320, easing: 'cubic-bezier(.2,.7,.2,1)' });
    t.reads.firstElementChild?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
  }
}

function segHtml(t: Turn, s: Seg, k: number) {
  if ('w' in s) return `<span class="w" data-s="${k}">${esc(s.w)}</span>`;
  const n = t.order.indexOf(s.c) + 1; const c = D.cases[s.c];
  const on = pane_key === s.c ? 'true' : 'false';
  return `<a class="cite w" href="${caseUrl(s.c)}" data-pane="${s.c}" data-on="${on}" aria-label="Source ${n}: ${esc(c.title)} case study" title="${esc(c.title)} case study" data-s="${k}">${n}</a><span class="w" data-s="${k}">${esc(s.post)}</span>`;
}

// The whole answer is laid out up front, invisible, so revealing words never
// reflows the paragraph: nothing below or around them moves.
function prime(t: Turn) {
  const have = t.ans.querySelectorAll('[data-s]').length ? Number((t.ans.lastElementChild as HTMLElement).dataset.s) + 1 : 0;
  if (have < t.segs.length) t.ans.insertAdjacentHTML('beforeend', t.segs.slice(have).map((s, j) => segHtml(t, s, have + j)).join(''));
}
function streamTo(t: Turn, m: number) {
  prime(t);
  for (let k = t.shown; k < m; k++) t.ans.querySelectorAll(`[data-s="${k}"]`).forEach((n) => n.classList.add('on'));
  t.shown = m;
}
// Drop the words that were laid out but never revealed (after Stop).
function trim(t: Turn) {
  t.ans.querySelectorAll<HTMLElement>('[data-s]').forEach((n) => { if (Number(n.dataset.s) >= t.shown) n.remove(); });
}

function settle(t: Turn) {
  t.amsg.querySelectorAll('.note').forEach((n) => n.remove());
  if (t.phase === 'stopped') {
    trim(t);
    t.amsg.insertAdjacentHTML('beforeend', '<div class="note rise">Stopped.<button class="btn2 cont" type="button">Continue the answer</button></div>');
    return;
  }
  t.ans.classList.remove('fx-comic'); t.fxAt = undefined;
  if (t.amsg.dataset.settled) return;
  t.amsg.dataset.settled = '1';
  const d = D.answers[t.i];
  const add = (html: string) => t.amsg.insertAdjacentHTML('beforeend', html);
  if (t.ai) add('<p class="aiby rise">Written by Claude from this site’s case studies, résumé and references. It can be wrong; email me to check anything.</p>');
  else if (t.saved) add('<p class="aiby rise">I’ve saved the question, anonymously, so I can write a proper answer.</p>');
  if (d.panel && !t.ai) {
    const tpl = document.getElementById('t-' + d.panel) as HTMLTemplateElement | null;
    if (tpl) {
      const n = tpl.content.cloneNode(true) as DocumentFragment;
      n.firstElementChild?.classList.add('rise');
      t.amsg.appendChild(n);
      hydrate(t.amsg);
    }
  }
  const go = (on: boolean) => `<span class="go"><span>${on ? 'Close' : 'Read'}</span>${I('chevR', 15)}</span>`;
  const cards = t.order.map((slug, j) => {
    const c = D.cases[slug]; const on = pane_key === slug;
    return `<a class="card" href="${caseUrl(slug)}" data-pane="${slug}" data-on="${on}"${on ? ' aria-current="true"' : ''}><span class="cn">${j + 1}</span><span class="th"><img src="${c.thumb}" alt="" width="64" height="44" loading="lazy" decoding="async"></span><span class="ct"><span class="tt">${esc(c.title)}</span><span class="mt">Case study · ${esc(c.client)}, ${c.year}</span></span>${go(on)}</a>`;
  }).concat((d.pages ?? []).filter((k) => PAGES[k]).map((k) => {
    const g = PAGES[k]; const on = pane_key === k;
    return `<a class="card pcard" href="/${k}/" data-pane="${k}" data-on="${on}"${on ? ' aria-current="true"' : ''}><span class="cn" aria-hidden="true"></span><span class="th">${I(g.i, 18)}</span><span class="ct"><span class="tt">${esc(g.t)}</span><span class="mt">Page · ${esc(g.m)}</span></span>${go(on)}</a>`;
  }));
  if (cards.length) add(`<div class="cards rise${t.order.length ? '' : ' nonum'}">${cards.join('')}</div>`);
  add(`<div class="tools"><button class="ib copyAns" type="button" aria-label="Copy answer" title="Copy answer">${I('copy', 15)}</button></div>`);
  const follow = t.follow.map((j) => [j, D.chips[String(j)] || 'Tell me about ' + (D.answers[j]?.label ?? '')] as const);
  add(`<div class="follow rise"><span class="h" id="fh${turns.indexOf(t)}">Ask next</span><div role="group" aria-labelledby="fh${turns.indexOf(t)}">${follow.map(([j, l]) => `<button class="sug" type="button" data-k="${j}">${I('arrowR', 15)}<span>${esc(l)}</span></button>`).join('')}</div></div>`);
  live.textContent = plain(t);
  if (t === last()) requestAnimationFrame(() => keep(t.amsg.lastElementChild, t.el));
}

function plain(t: Turn) {
  return t.segs.map((s) => ('w' in s ? s.w : `[${D.cases[s.c].title}]${s.post}`)).join('').replace(/\s+/g, ' ').trim();
}

function clear() { timers.forEach(clearTimeout); timers = []; clearInterval(iv); }

/* ---------------------------------------------------------------- client feedback gags */
// Each plays once while the answer streams, then puts everything back.
function gag(t: Turn) {
  const fx = D.answers[t.i].fx; if (!fx || reduce()) return;
  const ease = 'cubic-bezier(.34,1.56,.64,1)';
  if (fx === 'logo') {
    // The mark swells and shoves the name aside, holds a beat, then thinks better of it.
    const svg = $('.top .brand svg'); if (!svg) return;
    const S = 2.6, push = svg.getBoundingClientRect().width * (S - 1) + 4;
    const k = (a: string, b: string) => [
      { transform: a, easing: ease }, { transform: b, offset: .25, easing: 'linear' }, { transform: b, offset: .7, easing: 'cubic-bezier(.65,0,.35,1)' }, { transform: a },
    ];
    svg.style.transformOrigin = 'left center';
    svg.animate(k('scale(1)', `scale(${S})`), { duration: 2400 });
    $$('.top .brand > span, .top .newchat').forEach((n) => n.animate(k('none', `translateX(${push}px)`), { duration: 2400 }));
  } else if (fx === 'pop') {
    const glow = '0 0 0 2px #FF2BD6,0 0 18px 4px rgba(255,43,214,.55),0 0 42px 10px rgba(0,224,255,.45)';
    [t.el.querySelector('.umsg'), $('.dock .composer'), $('.top .brand')].forEach((n, k) => n?.animate([
      { boxShadow: 'none', transform: 'none' },
      { boxShadow: glow, transform: 'rotate(-1.5deg) scale(1.03)', offset: .2 },
      { boxShadow: glow, transform: 'rotate(1.5deg) scale(1.03)', offset: .4 },
      { boxShadow: glow, transform: 'rotate(-1deg) scale(1.02)', offset: .6 },
      { boxShadow: 'none', transform: 'none' },
    ], { duration: 1600, delay: k * 60, easing: 'ease-in-out' }));
  } else if (fx === 'space') {
    const k = { duration: 2000, easing: 'cubic-bezier(.65,0,.35,1)' };
    t.ans.animate([{ letterSpacing: 'normal', wordSpacing: 'normal' }, { letterSpacing: '.14em', wordSpacing: '.6em', offset: .35 }, { letterSpacing: '.14em', wordSpacing: '.6em', offset: .6 }, { letterSpacing: 'normal', wordSpacing: 'normal' }], k);
    t.el.querySelector('.umsg')?.animate([{ transform: 'none' }, { transform: 'translateY(-14px)', offset: .35 }, { transform: 'translateY(-14px)', offset: .6 }, { transform: 'none' }], k);
  } else if (fx === 'comic') {
    // Comic Sans until the word "no.", then the real typeface returns mid-sentence.
    const at = t.segs.findIndex((s) => 'w' in s && /^no\./.test(s.w));
    t.ans.classList.add('fx-comic'); t.fxAt = at < 0 ? Math.floor(t.segs.length / 2) : at; t.fxHold = true;
  }
}

function stream() {
  clearInterval(iv);
  const t = last(); if (!t) return;
  t.phase = 'streaming';
  t.amsg.querySelectorAll('.note').forEach((n) => n.remove());
  renderReads(t); prime(t); syncComposer();
  if (!t.shown) gag(t);
  iv = window.setInterval(() => {
    // A dramatic pause before the answer changes its mind.
    if (t.fxHold && t.shown === t.fxAt) { t.fxHold = false; clearInterval(iv); timers.push(window.setTimeout(stream, 1300)); return; }
    const m = Math.min(t.segs.length, t.shown + 1);
    streamTo(t, m);
    if (t.fxAt !== undefined && m > t.fxAt) { t.ans.classList.remove('fx-comic'); t.fxAt = undefined; }
    if (m >= t.segs.length) { clearInterval(iv); t.phase = 'done'; settle(t); syncComposer(); return; }
    keep(t.ans.querySelector(`[data-s="${m - 1}"]`));
  }, 38);
}

function stop() {
  const t = last(); if (!t || !busy()) return;
  clear();
  t.phase = 'stopped'; t.readStep = D.answers[t.i].reads.length;
  renderReads(t); settle(t); syncComposer();
}

function activate() {
  if (body.classList.contains('active')) return;
  body.classList.add('active');
  entry.hidden = true; cs.hidden = false; dock.hidden = false;
  $('.newchat').hidden = false;
}

// Unmatched questions go to /api/ask, which may answer with Claude (see functions/api/ask.ts).
type Ai = { a: string | null; saved: boolean };
async function askAi(q: string): Promise<Ai> {
  try {
    const r = await fetch('/api/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ q }), signal: AbortSignal.timeout(28000) });
    if (!r.ok) return { a: null, saved: false };
    const j = await r.json() as { a?: unknown; saved?: unknown };
    return { a: typeof j.a === 'string' && j.a ? j.a : null, saved: j.saved === true };
  } catch { return { a: null, saved: false }; }
}

function ask(i: number, asked?: string, ans?: string, follow?: number[], pending?: Promise<Ai>) {
  clear();
  // Freeze anything still running in an earlier turn.
  turns.forEach((x) => {
    if (x.phase === 'reading' || x.phase === 'streaming') { x.phase = 'stopped'; x.readStep = D.answers[x.i].reads.length; renderReads(x); settle(x); }
  });
  $$('.follow', thread).forEach((f) => f.remove());
  const d = D.answers[i];
  const { segs, order } = parse(ans || d.a);
  const el = document.createElement('article'); el.className = 'turn';
  el.innerHTML = `<div class="umsg"></div><div class="amsg"><div class="rlist"></div><p class="ans"></p></div>`;
  $('.umsg', el).textContent = asked || d.q;
  auto = true;
  const t: Turn = { i, asked: asked || d.q, segs, order, follow: follow ?? d.f, phase: d.reads.length ? 'reading' : 'streaming', shown: 0, readStep: 0, el, amsg: $('.amsg', el), ans: $('.ans', el), reads: $('.rlist', el) };
  turns.push(t);
  const fromEntry = !body.classList.contains('active');
  activate();
  thread.appendChild(el);
  ask1.value = ''; ask2.value = '';
  if (fromEntry && document.activeElement === ask1) ask2.focus({ preventScroll: true });
  body.classList.remove('is-focus'); syncFocusBtn();
  live.textContent = '';
  const wait = d.reads.length ? 380 * d.reads.length + 240 : 240;
  // Swap in the AI answer once it arrives, unless the visitor has moved on.
  const apply = (r: Ai) => {
    if (t !== last() || t.phase === 'stopped' || t.phase === 'done') return false;
    t.saved = r.saved;
    if (r.a) { const p = parse(r.a); t.segs = p.segs; t.order = p.order; t.ai = true; }
    return true;
  };
  if (reduce()) {
    const fin = () => { t.readStep = d.reads.length; t.phase = 'done'; renderReads(t); streamTo(t, t.segs.length); settle(t); syncComposer(); };
    if (pending) { renderReads(t); syncComposer(); pending.then((r) => apply(r) && fin()); } else fin();
    return;
  }
  renderReads(t); syncComposer();
  requestAnimationFrame(() => keep(t.reads.lastElementChild || t.el));
  // While Claude is asked, the source row keeps its spinner.
  if (!pending) d.reads.forEach((_, k) => timers.push(window.setTimeout(() => { t.readStep = k + 1; renderReads(t); keep(t.reads.lastElementChild); }, 380 * (k + 1))));
  if (pending) Promise.all([pending, new Promise((ok) => setTimeout(ok, wait))]).then(([r]) => { if (apply(r)) stream(); });
  else timers.push(window.setTimeout(stream, wait));
}

function newChat() {
  clear(); turns = []; thread.innerHTML = '';
  body.classList.remove('active', 'busy');
  entry.hidden = false; cs.hidden = true; dock.hidden = true;
  $('.newchat').hidden = true;
  ask1.value = ''; ask2.value = '';
  closePane(true);
  syncComposer();
  ask1.focus({ preventScroll: true });
}

/* ---------------------------------------------------------------- reading pane */
const cache = new Map<string, Promise<{ doc: HTMLElement; title: string }>>();
const urlFor = (key: string) => (NAV[key] ? `/${key}/` : caseUrl(key));
const keyFor = (path: string) => {
  const m = path.match(/^\/(work|about|resume|contact)\/?(?:([a-z0-9-]+)\/?)?$/);
  if (!m) return '';
  if (m[1] === 'work' && m[2]) return D.cases[m[2]] ? m[2] : '';
  return m[2] ? '' : m[1];
};

function load(key: string) {
  const url = urlFor(key);
  if (!cache.has(url)) {
    cache.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.text(); }).then((html) => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      return { doc: doc.querySelector<HTMLElement>('main .doc')!, title: doc.title };
    }).catch((e) => { cache.delete(url); throw e; }));
  }
  return cache.get(url)!;
}

function syncFocusBtn() {
  const on = body.classList.contains('is-focus');
  const b = $('.focusBtn');
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', on ? 'Show chat' : 'Hide chat'); b.title = on ? 'Show chat' : 'Hide chat';
}

function markCurrent() {
  const nav = pane_key ? (NAV[pane_key] ? pane_key : 'work') : '';
  $$('.nl, .mi').forEach((a) => { if (a.dataset.pane === nav) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  $$('.cite, .card', thread).forEach((a) => {
    const on = a.dataset.pane === pane_key;
    a.dataset.on = String(on);
    const v = a.querySelector('.go > span'); if (v) v.textContent = on ? 'Close' : 'Read';
    if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
  });
}

let seq = 0;
async function openPane(key: string, push = true) {
  const n = ++seq;
  let got;
  try { got = await load(key); } catch { location.href = urlFor(key); return; }
  if (n !== seq || !got.doc) return;
  const doc = got.doc.cloneNode(true) as HTMLElement;
  // Pane-only tweaks: the "ask" button stays on this page.
  ps.replaceChildren(doc);
  hydrate(ps);
  pane_key = key;
  const isCase = !NAV[key];
  $('#pane-title').textContent = isCase ? D.cases[key].title : NAV[key];
  $('.crumb .up', pane).hidden = !isCase; $('.crumb .sl', pane).hidden = !isCase;
  const was = !pane.hidden;
  pane.hidden = false;
  if (!was) { pane.style.animation = 'none'; void pane.offsetWidth; pane.style.animation = ''; }
  body.classList.add('has-pane');
  ps.scrollTop = 0;
  document.title = got.title || HOME_TITLE;
  if (push) history.pushState({ pane: key }, '', urlFor(key));
  markCurrent();
  const h1 = ps.querySelector<HTMLElement>('h1');
  if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
}

function closePane(silent = false) {
  if (pane.hidden && !body.classList.contains('has-pane')) return;
  const prev = pane_key;
  pane.hidden = true; ps.replaceChildren();
  body.classList.remove('has-pane', 'is-focus'); syncFocusBtn();
  pane_key = ''; document.title = HOME_TITLE;
  if (location.pathname !== '/') history.pushState({}, '', '/');
  markCurrent();
  if (!silent) {
    const back = prev && thread.querySelector<HTMLElement>(`[data-pane="${prev}"]`);
    (back || (body.classList.contains('active') ? ask2 : ask1)).focus({ preventScroll: true });
  }
}

/* ---------------------------------------------------------------- events */
document.addEventListener('submit', (e) => {
  const f = (e.target as HTMLElement).closest('[data-ask-form]'); if (!f) return;
  e.preventDefault();
  if (busy()) { stop(); return; }
  const inp = f.querySelector<HTMLInputElement>('input')!;
  const raw = inp.value.trim(); if (!raw) { inp.focus(); return; }
  const r = route(raw); ask(r.i, raw, r.ans, r.follow, r.i === NOT_FOUND ? askAi(raw) : undefined);
});
/* ---------------------------------------------------------------- rotating placeholder */
// The placeholder cycles through real questions and a few classic client requests.
// Tab, in an empty field, takes whichever one is showing. Touch screens have no Tab key,
// so there a small Use button in the field does the same.
const PRESETS = [
  'What did you design for iYurek?', 'Make the logo bigger', 'How do you make dense dashboards readable?',
  'How was this chat built?', 'Can you make it pop?', 'What’s your biggest measurable win?',
  'Have you led a team?', 'Add more white space', 'What did you change at SimpleTire?',
  'Do you write code?', 'Use Comic Sans', 'How do you make products accessible?',
  'Tell me about the HVAC controller app', 'What do colleagues say about you?',
];
{
  let n = -1;
  const fields = [ask1, ask2].map((inp) => {
    const f = inp.parentElement as HTMLElement; const ph = $('.cph', f); const use = $<HTMLButtonElement>('.usek', f);
    ph.textContent = inp.placeholder; f.classList.add('rot');
    return { inp, f, ph, use };
  });
  // The send button follows the text the visitor can actually see.
  const set = (ph: HTMLElement, text: string) => {
    ph.textContent = text; preset = text;
    fields.forEach(({ use }) => use.setAttribute('aria-label', `Use suggestion: ${text}`));
  };
  const show = (text: string) => fields.forEach(({ f, ph }) => {
    f.classList.toggle('q', n >= 0);
    if (reduce() || !ph.animate || f.offsetParent === null) { set(ph, text); return; }
    ph.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-6px)' }], { duration: 160, easing: 'ease-in' })
      .finished.then(() => {
        set(ph, text);
        ph.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' });
      }, () => { set(ph, text); });
  });
  if (!reduce()) {
    window.setInterval(() => {
      if (document.hidden || fields.some(({ inp }) => inp.value && inp.offsetParent)) return;
      n = (n + 1) % PRESETS.length; show(PRESETS[n]);
    }, 3200);
  }
  const take = (inp: HTMLInputElement) => {
    inp.value = preset;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  };
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || n < 0) return;
    const fld = fields.find(({ inp }) => inp === e.target); if (!fld || fld.inp.value) return;
    e.preventDefault();
    take(fld.inp);
    fld.inp.setSelectionRange(fld.inp.value.length, fld.inp.value.length);
  });
  // Fills the field without focusing it, so the keyboard doesn't jump up; the send button lights.
  fields.forEach(({ inp, use }) => use.addEventListener('click', () => { if (n >= 0 && !inp.value) take(inp); }));
}

document.addEventListener('input', (e) => { if ((e.target as HTMLElement).closest('[data-ask-form]')) syncComposer(); });

const plainClick = (e: MouseEvent) => !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0);

document.addEventListener('click', (e) => {
  const el = e.target as HTMLElement;
  if (el.closest('.lb')) return;
  const sug = el.closest<HTMLElement>('.sug[data-k]');
  if (sug) { ask(Number(sug.dataset.k)); return; }
  if (el.closest('.cont')) { stream(); return; }
  const cp = el.closest<HTMLElement>('.copyAns');
  if (cp) {
    const t = turns.find((x) => x.el.contains(cp)); if (!t) return;
    copy(plain(t)).then(() => {
      cp.innerHTML = `<span class="pop" style="display:grid;color:var(--ok)">${I('check', 14)}</span>`;
      cp.setAttribute('aria-label', 'Copied'); cp.title = 'Copied'; announce('Answer copied');
      clearTimeout(Number(cp.dataset.t));
      cp.dataset.t = String(setTimeout(() => { cp.innerHTML = I('copy', 15); cp.setAttribute('aria-label', 'Copy answer'); cp.title = 'Copy answer'; }, 1600));
    });
    return;
  }
  const srcs = el.closest<HTMLElement>('.srcs');
  if (srcs) {
    const open = srcs.getAttribute('aria-expanded') !== 'true';
    srcs.setAttribute('aria-expanded', String(open));
    const l = document.getElementById(srcs.getAttribute('aria-controls')!)!; l.hidden = !open; if (open) l.classList.add('rise');
    ($('.cv', srcs)).style.transform = open ? 'rotate(180deg)' : '';
    return;
  }
  if (el.closest('.newchat') || (el.closest('[data-newchat]') && plainClick(e))) { e.preventDefault(); newChat(); return; }
  if (el.closest('.focusBtn')) { body.classList.toggle('is-focus'); syncFocusBtn(); return; }
  if (el.closest('.backChat, .closePane')) { closePane(); return; }
  const a = el.closest<HTMLAnchorElement>('a[href]');
  if (!a || !plainClick(e) || a.target === '_blank') return;
  // "Ask about this project" inside the pane asks right here.
  if (a.dataset.ask) {
    e.preventDefault();
    const k = D.cases[a.dataset.ask]?.i; if (k === undefined || k < 0) return;
    if (!wide()) closePane(true);
    ask(16 + k);
    return;
  }
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return;
  if (url.pathname === '/') { e.preventDefault(); if (url.search.startsWith('?ask=')) return; closePane(); return; }
  const key = keyFor(url.pathname);
  if (!key) return;
  e.preventDefault();
  const m = $('#menu'); if (m && !m.hidden) $('.menuBtn').click();
  // A source that is already open closes on a second press; anything else
  // already showing just takes focus instead of stacking history entries.
  if (key === pane_key && !pane.hidden) {
    if (a.matches('.cite, .card')) closePane(); else ps.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
    return;
  }
  openPane(key);
});

// Warm the pane cache on intent.
document.addEventListener('pointerover', (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[data-pane], #ps a[href^="/"]');
  if (!a) return;
  const key = keyFor(new URL(a.href, location.href).pathname);
  if (key) load(key).catch(() => {});
}, { passive: true });

document.addEventListener('keydown', (e) => {
  // The lightbox handles its own Escape first; that press must not close the panel too.
  if (e.key !== 'Escape' || e.defaultPrevented || pane.hidden) return;
  if (document.querySelector('.lb:not([hidden])') || !$('#menu').hidden) return;
  if (pane.contains(document.activeElement)) { e.preventDefault(); closePane(); }
});

addEventListener('popstate', () => {
  const key = keyFor(location.pathname);
  if (key) openPane(key, false); else closePane(true);
});

/* ---------------------------------------------------------------- start */
syncComposer();
const q = new URLSearchParams(location.search).get('ask');
if (q && D.cases[q]) {
  history.replaceState({}, '', '/');
  ask(16 + D.cases[q].i);
  if (wide()) openPane(q, true);
} else if (q) {
  history.replaceState({}, '', '/');
}
