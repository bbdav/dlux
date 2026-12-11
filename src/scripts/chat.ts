// The home page: a scripted, grounded chat about David's work, plus a reading
// pane that loads the real pages (/work/…, /about/ …) beside the conversation.
import icons from '../data/icons.json';
import spin from '../data/spin.svg?raw';
import { hydrate, copy, announce } from './ui';
import { makeRouter } from './route';

type Answer = { label: string; q: string; a: string; reads: string[][]; f: number[]; panel: string };
type Case = { title: string; client: string; year: string; thumb: string; i: number };
type Data = { answers: Answer[]; chips: Record<string, string>; order: string[]; cases: Record<string, Case> };
type Seg = { w: string } | { c: string; post: string };
type Turn = {
  i: number; asked: string; segs: Seg[]; order: string[];
  phase: 'reading' | 'streaming' | 'stopped' | 'done';
  follow: number[];
  shown: number; readStep: number;
  el: HTMLElement; amsg: HTMLElement; ans: HTMLElement; reads: HTMLElement;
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

let turns: Turn[] = [];
let timers: number[] = [];
let iv = 0;
let pane_key = '';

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

function pin(force = false) {
  if (force || cs.scrollHeight - cs.scrollTop - cs.clientHeight < 160) cs.scrollTop = cs.scrollHeight;
}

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
    t.reads.className = 'rlist';
    t.reads.innerHTML = d.reads.slice(0, Math.min(nr, t.readStep + 1)).map((r, j) => {
      const done = j < t.readStep;
      return `<div class="rl rise">${done ? I('check', 14) : spin}<span class="${done ? '' : 'shim'}">${esc(done ? r[0] : 'Reading')} ${esc(r[1])}</span></div>`;
    }).join('');
    return;
  }
  if (t.reads.dataset.done) return;
  t.reads.dataset.done = '1';
  t.reads.className = 'rsrc';
  const label = d.reads[0][0] === 'Searched' ? 'Searched my writing' : `Read ${nr} ${nr === 1 ? 'source' : 'sources'}`;
  const id = 'rl' + Math.random().toString(36).slice(2, 8);
  t.reads.innerHTML = `<button class="srcs" type="button" aria-expanded="false" aria-controls="${id}">${I('doc', 14)}${label}<span class="cv">${I('chevD', 14)}</span></button>
    <div class="rlist" id="${id}" hidden>${d.reads.map((r) => `<div class="rl">${I('check', 14)}<span>${esc(r[0])} <span class="rw">${esc(r[1])}</span> · ${esc(r[2] || '—')}</span></div>`).join('')}</div>`;
}

function segHtml(t: Turn, s: Seg) {
  if ('w' in s) return `<span>${esc(s.w)}</span>`;
  const n = t.order.indexOf(s.c) + 1; const c = D.cases[s.c];
  const on = pane_key === s.c ? 'true' : 'false';
  return `<a class="cite" href="${caseUrl(s.c)}" data-pane="${s.c}" data-on="${on}" aria-label="Source ${n}: ${esc(c.title)} case study" title="${esc(c.title)} case study">${n}</a><span>${esc(s.post)}</span>`;
}

function streamTo(t: Turn, m: number) {
  const caret = $('.caret', t.ans);
  const html = t.segs.slice(t.shown, m).map((s) => segHtml(t, s)).join('');
  if (caret) caret.insertAdjacentHTML('beforebegin', html); else t.ans.insertAdjacentHTML('beforeend', html);
  t.shown = m;
}

function settle(t: Turn) {
  $('.caret', t.ans)?.remove();
  t.amsg.querySelectorAll('.note').forEach((n) => n.remove());
  if (t.phase === 'stopped') {
    t.amsg.insertAdjacentHTML('beforeend', '<div class="note rise">Stopped.<button class="btn2 cont" type="button">Continue the answer</button></div>');
    return;
  }
  if (t.amsg.dataset.settled) return;
  t.amsg.dataset.settled = '1';
  const d = D.answers[t.i];
  const add = (html: string) => t.amsg.insertAdjacentHTML('beforeend', html);
  if (d.panel) {
    const tpl = document.getElementById('t-' + d.panel) as HTMLTemplateElement | null;
    if (tpl) {
      const n = tpl.content.cloneNode(true) as DocumentFragment;
      n.firstElementChild?.classList.add('rise');
      t.amsg.appendChild(n);
      hydrate(t.amsg);
    }
  }
  if (t.order.length) {
    add(`<div class="cards rise">${t.order.map((slug, j) => {
      const c = D.cases[slug]; const on = pane_key === slug;
      return `<a class="card" href="${caseUrl(slug)}" data-pane="${slug}" data-on="${on}"><span class="cn">${j + 1}</span><span class="th"><img src="${c.thumb}" alt="" width="64" height="44" loading="lazy" decoding="async"></span><span class="ct"><span class="tt">${esc(c.title)}</span><span class="mt">Case study · ${esc(c.client)}, ${c.year}</span></span><span class="go"><span>${on ? 'Open' : 'Read'}</span>${I('chevR', 15)}</span></a>`;
    }).join('')}</div>`);
  }
  add(`<div class="tools"><button class="ib copyAns" type="button" aria-label="Copy answer" title="Copy answer">${I('copy', 15)}</button></div>`);
  const follow = t.follow.map((j) => [j, D.chips[String(j)] || 'Tell me about ' + (D.answers[j]?.label ?? '')] as const);
  add(`<div class="follow rise"><span class="h" id="fh${turns.indexOf(t)}">Ask next</span><div role="group" aria-labelledby="fh${turns.indexOf(t)}">${follow.map(([j, l]) => `<button class="sug" type="button" data-k="${j}">${I('arrowR', 15)}<span>${esc(l)}</span></button>`).join('')}</div></div>`);
  live.textContent = plain(t);
}

function plain(t: Turn) {
  return t.segs.map((s) => ('w' in s ? s.w : `[${D.cases[s.c].title}]${s.post}`)).join('').replace(/\s+/g, ' ').trim();
}

function clear() { timers.forEach(clearTimeout); timers = []; clearInterval(iv); }

function stream() {
  clearInterval(iv);
  const t = last(); if (!t) return;
  t.phase = 'streaming';
  if (!$('.caret', t.ans)) t.ans.insertAdjacentHTML('beforeend', '<span class="caret" aria-hidden="true"></span>');
  t.amsg.querySelectorAll('.note').forEach((n) => n.remove());
  renderReads(t); syncComposer();
  iv = window.setInterval(() => {
    const m = Math.min(t.segs.length, t.shown + 1);
    streamTo(t, m);
    if (m >= t.segs.length) { clearInterval(iv); t.phase = 'done'; settle(t); syncComposer(); }
    pin();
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

function ask(i: number, asked?: string, ans?: string, follow?: number[]) {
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
  const t: Turn = { i, asked: asked || d.q, segs, order, follow: follow ?? d.f, phase: d.reads.length ? 'reading' : 'streaming', shown: 0, readStep: 0, el, amsg: $('.amsg', el), ans: $('.ans', el), reads: $('.rlist', el) };
  turns.push(t);
  const fromEntry = !body.classList.contains('active');
  activate();
  thread.appendChild(el);
  ask1.value = ''; ask2.value = '';
  if (fromEntry && document.activeElement === ask1) ask2.focus({ preventScroll: true });
  body.classList.remove('is-focus'); syncFocusBtn();
  live.textContent = '';
  if (reduce()) {
    t.readStep = d.reads.length; t.phase = 'done';
    renderReads(t); streamTo(t, segs.length); settle(t); syncComposer(); pin(true);
    return;
  }
  renderReads(t); syncComposer();
  requestAnimationFrame(() => pin(true));
  d.reads.forEach((_, k) => timers.push(window.setTimeout(() => { t.readStep = k + 1; renderReads(t); }, 380 * (k + 1))));
  timers.push(window.setTimeout(stream, d.reads.length ? 380 * d.reads.length + 240 : 240));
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
    const v = a.querySelector('.go > span'); if (v) v.textContent = on ? 'Open' : 'Read';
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
  const r = route(raw); ask(r.i, raw, r.ans, r.follow);
});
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
      setTimeout(() => { cp.innerHTML = I('copy', 15); cp.setAttribute('aria-label', 'Copy answer'); cp.title = 'Copy answer'; }, 1600);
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
  if (e.key !== 'Escape' || pane.hidden) return;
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
