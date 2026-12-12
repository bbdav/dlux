// Maps a typed question to one of the written answers. No AI: phrase and
// keyword matching with light stemming and typo tolerance, then a similarity
// fallback over the answers themselves, then an honest "not written" reply
// that suggests the closest questions instead of a dead end.

export type Routed = { i: number; ans?: string; follow?: number[] };
type Answer = { label: string; q: string; a: string };

export const NOT_FOUND = 11;
const HELLO = 10, AGE = 8, RUDE = 9, RATES = 12;
// Classic client feedback, answered with a visual gag (see fx in chat.ts).
const LOGO = 30, POP = 31, SPACE = 32, COMIC = 33, CODE = 34, CHAT = 35, FINTECH = 36, INDUSTRIES = 37, ZOOMINFO = 38, TECSYS = 39, AVAIL = 40, AUTH = 41, WEAK = 42, TOOLS = 43;

const QUIPS = {
  age: ['A designer never reveals their age, only their years of experience: more than twenty.', 'Old enough to have designed for 1024 by 768. Young enough to still argue about corner radii.', 'My age is under NDA. My experience isn’t: twenty years and nine companies.'],
  rude: ['Noted. I’ve had harsher design critiques, and I shipped those projects anyway. Want the numbers?', 'Fair. I’ll file that under qualitative feedback. Meanwhile, ask me about something I’m better at than comebacks.'],
};

// Phrases are written plainly; they are normalised and stemmed like the question.
// A multi-word phrase counts more than a single word.
const INTENTS: [number, string[]][] = [
  [AVAIL, ['when can you start', 'start date', 'how soon', 'notice period', 'notice', 'full time', 'permanent', 'permanent role', 'why are you leaving', 'why leave', 'why did you leave', 'why do you want to leave', 'why are you looking', 'reason for leaving', 'part time', 'new role', 'next role', 'ideal role', 'looking for a new role']],
  [AUTH, ['visa', 'sponsorship', 'sponsor', 'work permit', 'authorized', 'authorised', 'authorization', 'authorisation', 'citizen', 'citizenship', 'green card', 'legally']],
  [WEAK, ['weakness', 'weaknesses', 'failure', 'failures', 'failed', 'mistake', 'mistakes', 'didnt go well', 'did not go well', 'went wrong']],
  [TOOLS, ['jira', 'linear', 'ticket', 'tickets', 'ticketing', 'project management tool']],
  [FINTECH, ['fintech', 'finance', 'financial', 'bank', 'banks', 'banking', 'rbc', 'royal bank', 'investing', 'digital investing', 'wealth']],
  [INDUSTRIES, ['industries', 'industry', 'domains', 'sectors', 'verticals', 'healthcare', 'health care', 'hospital', 'hospitals', 'medical', 'which industries', 'what industries']],
  [ZOOMINFO, ['zoominfo', 'zoom info', 'zi workflows']],
  [TECSYS, ['tecsys', 'supply chain', 'warehouse', 'logistics']],
  [CODE, ['code', 'coding', 'can you code', 'write code', 'do you code', 'programming', 'program', 'developer', 'front end developer', 'frontend', 'front end', 'html', 'css', 'javascript', 'implement', 'implementation', 'design qa', 'qa', 'quality assurance', 'inspect', 'build it yourself', 'technical']],
  [CHAT, ['this chat', 'this site', 'this website', 'chat built', 'site built', 'how does this work', 'how does this chat work', 'how was this built', 'who built this', 'are you real', 'are you a bot', 'is this a bot', 'are you ai', 'is this ai', 'is this chatgpt', 'real person', 'scripted']],
  [26, ['managed a team', 'manage a team', 'lead a design team', 'led a design team', 'lead a team', 'team management', 'design manager', 'manage', 'manager', 'management', 'managed people', 'manage people', 'managing people', 'people manager', 'lead a team', 'led a team', 'leading a team', 'team lead', 'design lead', 'leadership', 'leader', 'mentor', 'mentoring', 'direct reports', 'reports to you']],
  [27, ['us company', 'us companies', 'american company', 'remote', 'remotely', 'work remote', 'work remotely', 'remote work', 'work from home', 'wfh', 'timezone', 'time zone', 'eastern time', 'relocate', 'relocation', 'relocating', 'move to', 'willing to move', 'moving', 'onsite', 'on site', 'in office', 'in the office', 'office', 'hybrid', 'commute', 'in person']],
  [28, ['accessibility', 'accessible', 'work accessible', 'designs accessible', 'products accessible', 'a11y', 'wcag', 'screen reader', 'screen readers', 'contrast', 'inclusive', 'inclusivity', 'color blind', 'colour blind', 'aria', 'keyboard navigation', 'disability', 'disabilities']],
  [29, ['branding', 'brand', 'brands', 'logo', 'logos', 'visual identity', 'brand identity', 'identity', 'graphic design', 'graphic designer']],
  [25, ['projects', 'project list', 'portfolio', 'case studies', 'case study', 'show me your work', 'what have you worked on', 'what have you designed', 'what did you design', 'what have you built', 'examples', 'samples', 'past work', 'previous work', 'all work', 'other projects', 'which projects', 'what projects', 'best work']],
  [0, ['where do you work', 'where are you working', 'where you work', 'who do you work for', 'who are you working for', 'current job', 'current role', 'current position', 'current company', 'current employer', 'employer', 'what company are you', 'company are you at', 'which company', 'currently', 'right now', 'these days', 'nowadays', 'working on', 'work on', 'oec', 'collision repair', 'day job', 'lately', 'recently', 'recent', 'present', 'what do you do now', 'your job']],
  [5, ['resume', 'cv', 'pdf', 'download', 'where have you worked', 'where did you work', 'where else have you worked', 'work history', 'employment history', 'job history', 'work experience', 'past jobs', 'previous jobs', 'previous roles', 'companies', 'employers', 'jobs']],
  [4, ['background', 'education', 'experience', 'career', 'study', 'studied', 'school', 'degree', 'university', 'technion', 'years', 'how long', 'history', 'who are you', 'about you', 'about yourself', 'yourself', 'introduce', 'bio', 'your story', 'who is david', 'languages', 'speak', 'hebrew', 'russian', 'english', 'where are you', 'where are you based', 'where do you live', 'where are you from', 'location', 'located', 'live', 'based', 'toronto', 'canada', 'bradford', 'gta', 'toptal', 'top 3', 'seniority', 'senior', 'why should we hire you', 'why should i hire you', 'why hire you', 'what makes you different', 'stand out', 'unique']],
  [6, ['recommendation', 'recommend', 'reference', 'testimonial', 'review', 'people say', 'others say', 'colleagues say', 'say about you', 'think of you', 'think about you', 'colleague', 'coworker', 'co worker', 'managers say', 'what do people think', 'reputation', 'work with you', 'worked with you', 'working with you', 'like to work with', 'feedback about you', 'endorsement']],
  [7, ['contact', 'email', 'e mail', 'mail', 'reach you', 'reach', 'get in touch', 'touch', 'hire', 'hiring', 'hire you', 'available', 'availability', 'open to', 'looking for work', 'looking for a job', 'job search', 'opportunity', 'call', 'phone', 'linkedin', 'dribbble', 'medium', 'talk', 'meet', 'freelance', 'contract', 'connect', 'interview you', 'schedule', 'calendar', 'book', 'looking for', 'what are you looking for']],
  [RATES, ['salary', 'compensation', 'hourly', 'your rate', 'your rates', 'day rate', 'hourly rate', 'how much do you charge', 'how much', 'charge', 'pay', 'paid', 'price', 'pricing', 'fee', 'fees', 'expectations', 'budget', 'cost to hire']],
  [13, ['prioritize', 'prioritise', 'prioritization', 'priorities', 'trade offs', 'tradeoffs', 'how do you work', 'how you work', 'process', 'your process', 'design process', 'approach', 'principle', 'philosophy', 'belief', 'values', 'work style', 'working style', 'way of working', 'collaborate', 'collaboration', 'with developers', 'with engineers', 'handoff', 'hand off', 'stakeholders', 'team', 'teamwork', 'mindset']],
  [14, ['skills', 'skill', 'tools', 'tool', 'software', 'what do you use', 'figma', 'sketch', 'adobe', 'xd', 'react', 'typescript', 'tailwind', 'astro', 'framer', 'prototype', 'prototyping', 'stack', 'strength', 'strengths', 'good at', 'expertise', 'expert in', 'specialty', 'specialise', 'specialize', 'capabilities', 'what can you do', 'what do you do', 'kind of designer', 'type of designer', 'what kind of design', 'ux', 'ui', 'ux ui', 'ui ux', 'product designer', 'mobile', 'ios', 'android', 'app design', 'apps', 'startup', 'startups']],
  [1, ['design system', 'design systems', 'system', 'systems', 'storybook', 'component', 'components', 'tokens', 'design tokens', 'library', 'style guide', 'ui kit', 'pattern library', 'consistency', 'scale', 'scaling']],
  [2, ['enterprise software', 'enterprise products', 'dense', 'density', 'data', 'data heavy', 'dashboard', 'dashboards', 'table', 'tables', 'complex', 'complexity', 'b2b', 'enterprise', 'charts', 'analytics', 'saas', 'power user', 'power users', 'information architecture', 'overwhelming', 'clutter', 'cluttered']],
  [3, ['proud of', 'metrics from', 'result', 'results', 'impact', 'metric', 'metrics', 'outcome', 'outcomes', 'numbers', 'kpi', 'conversion', 'roi', 'success', 'measurable', 'measure', 'proof', 'business value', 'improvement', 'improve', 'increase', 'lift', 'engagement', 'revenue', 'achievement', 'accomplishment', 'proud', 'biggest win', 'wins']],
  [15, ['research', 'researcher', 'interview', 'interviews', 'usability', 'user testing', 'user test', 'usability testing', 'testing', 'survey', 'surveys', 'persona', 'personas', 'journey map', 'journey maps', 'discovery', 'insight', 'insights', 'ab test', 'a b test', 'ab testing', 'validate', 'validation', 'user needs', 'talk to users', 'qualitative', 'quantitative', 'method', 'methods', 'ux research', 'user research', 'feedback', 'feedback loop']],
  [24, ['use ai', 'using ai', 'ai in your work', 'ai in your process', 'ai in your workflow', 'with ai', 'ai tools', 'ai', 'a i', 'artificial intelligence', 'llm', 'llms', 'gpt', 'chatgpt', 'openai', 'gemini', 'claude', 'claude code', 'claude design', 'figma agent', 'figma ai', 'figma make', 'cursor', 'copilot', 'machine learning', 'ml', 'genai', 'gen ai', 'generative', 'prompt', 'prompting', 'agent', 'agents', 'agentic', 'vibe coding', 'automation', 'chatbot', 'assistant', 'dlux']],
];

const PROJECTS: [number, string[]][] = [
  [16, ['iyurek', 'yurek', 'trading', 'wall street', 'market intelligence', 'stocks']],
  [17, ['plenum', 'agility', 'agility cms', 'cms', 'headless']],
  [18, ['publisher portal', 'insticator', 'portal', 'publisher', 'publishers']],
  [19, ['simpletire', 'simple tire', 'tire', 'tires', 'tyre', 'tyres', 'e commerce', 'ecommerce', 'online store', 'checkout']],
  [20, ['hvac controller', 'controller', 'air curtain', 'air curtains', 'iot', 'hvac', 'hvac app', 'bluetooth', 'thermostat']],
  [21, ['corporate website', 'corporate site', 'corporate', 'website redesign', 'quote request', 'quote requests']],
  [22, ['commenting', 'comments', 'comment', 'commenting system', 'reactions']],
  [23, ['mai', 'mai social', 'social network', 'social media', 'social app']],
];

const STOP = new Set('a an the and or but of to in on at for with by from is are was were be been am do does did you your yours i me my we our it its this that these those what which who how why when where can could would should will shall may might have has had about any some tell show give please want like know lot much more most just also there their them they he she his her as if so than then too very into out up'.split(' '));

export const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’'`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

export function stem(w: string) {
  if (w.length <= 3) return w;
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (w.endsWith('ing') && w.length > 5) return w.slice(0, -3);
  if (w.endsWith('ed') && w.length > 4) return w.slice(0, -2);
  if (w.endsWith('es') && /(ss|sh|ch|x)es$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) return w.slice(0, -1);
  return w;
}
const toks = (s: string) => norm(s).split(' ').filter(Boolean).map(stem);

function close(a: string, b: string) {
  // Edit distance within 1 (2 for long words), for catching typos.
  const max = b.length >= 8 ? 2 : 1;
  if (Math.abs(a.length - b.length) > max) return false;
  const d: number[] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]; d[0] = i; let rowMin = d[0];
    for (let j = 1; j <= b.length; j++) {
      const t = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t; rowMin = Math.min(rowMin, d[j]);
    }
    if (rowMin > max) return false;
  }
  return d[b.length] <= max;
}

/** Two adjacent letters swapped, e.g. iyruek for iyurek. */
function swapped(a: string, b: string) {
  if (a.length !== b.length) return false;
  const d = [...a].map((c, i) => (c === b[i] ? -1 : i)).filter((i) => i >= 0);
  return d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]];
}

type Compiled = [number, string[][]][];
const compile = (L: [number, string[]][]): Compiled => L.map(([i, ps]) => [i, ps.map(toks)]);
const C_INTENTS = compile(INTENTS);
const C_PROJECTS = compile(PROJECTS);

function score(q: string[], table: Compiled) {
  let best = -1, top = 0;
  for (const [i, phrases] of table) {
    let s = 0;
    for (const p of phrases) {
      if (p.length > 1) {
        for (let k = 0; k + p.length <= q.length; k++) {
          if (p.every((w, j) => q[k + j] === w)) { s += 1 + p.length; break; }
        }
      } else {
        const w = p[0];
        if (q.includes(w)) s += 1;
        else if (w.length >= 6 && q.some((x) => x.length >= 5 && x[0] === w[0] && (close(x, w) || swapped(x, w)))) s += 0.8;
      }
    }
    if (s > top) { top = s; best = i; }
  }
  return [best, top] as const;
}

const has = (q: string[], words: string[]) => words.some((w) => q.includes(w));
// Topics with nothing written yet. Better an honest "not written" than a near miss.
const UNWRITTEN = ['confluence', 'notion', 'miro', 'asana', 'trello', 'clickup', 'monday com'];

export function makeRouter(answers: Answer[], chipped: number[]) {
  // A tiny TF-IDF over each answer's own words, for questions the phrase lists miss.
  const docs = answers.map((a) => new Set(toks(`${a.label} ${a.q} ${a.a.replace(/\[\[[a-z0-9-]+\]\]/g, '')}`).filter((w) => !STOP.has(w) && w.length > 2)));
  const df = new Map<string, number>();
  docs.forEach((d) => d.forEach((w) => df.set(w, (df.get(w) || 0) + 1)));
  const idf = (w: string) => Math.log((docs.length + 1) / ((df.get(w) || 0) + 1));
  const similar = (q: string[]) => {
    const terms = [...new Set(q.filter((w) => !STOP.has(w) && w.length > 2))];
    return docs.map((d, i) => [i, terms.reduce((s, w) => s + (d.has(w) ? idf(w) : 0), 0)] as const)
      .filter(([i]) => ![AGE, RUDE, HELLO, NOT_FOUND, RATES, LOGO, POP, SPACE, COMIC].includes(i))
      .sort((a, b) => b[1] - a[1]);
  };
  let quip = 0;

  return function route(raw: string): Routed {
    const q = toks(raw);
    const n = norm(raw);
    const phrase = (s: string) => (' ' + n + ' ').includes(' ' + s + ' ');
    if (phrase('how old') || has(q, ['age', 'born', 'birthday', 'birth'])) return { i: AGE, ans: QUIPS.age[quip++ % QUIPS.age.length] };
    if (has(q, ['stupid', 'idiot', 'dumb', 'suck', 'wtf', 'fuck', 'fucking', 'shit', 'crap', 'garbage', 'trash', 'useless', 'loser', 'moron', 'lame'])) return { i: RUDE, ans: QUIPS.rude[quip++ % QUIPS.rude.length] };
    // Checked before the intents, so "make the logo bigger" isn't a branding question.
    if (phrase('comic sans') || has(q, ['comicsan', 'papyru'])) return { i: COMIC };
    if (has(q, ['logo']) && has(q, ['bigger', 'larger', 'big', 'huge', 'bolder', 'increase', 'enlarge', 'scale'])) return { i: LOGO };
    if (has(q, ['pop', 'pops', 'poppy', 'zing', 'pizzazz', 'snazzy', 'jazz']) && q.length <= 7) return { i: POP };
    if (['white space', 'whitespace', 'more space', 'more padding', 'breathing room', 'negative space', 'more air'].some(phrase) && has(q, ['more', 'add', 'need', 'increase', 'bigger'])) return { i: SPACE };
    const unwritten = UNWRITTEN.some(phrase);
    const [best, sc] = unwritten ? [-1, 0] as const : score(q, C_INTENTS);
    const [pb, ps] = score(q, C_PROJECTS);
    const about = ['tell me about', 'about the', 'what is', 'what was', 'walk me through', 'more about', 'show me', 'explain', 'how did you', 'what did you'].some(phrase);
    // A named project wins: its answer covers that project's research, results and process.
    // Only contact and rates questions stay general.
    if (!unwritten && pb >= 0 && (best < 0 || about || ps >= sc || ![7, RATES].includes(best))) return { i: pb };
    if (best >= 0 && sc >= 1) return { i: best };
    if (q.length <= 4 && has(q, ['hi', 'hello', 'hey', 'yo', 'hiya', 'howdy', 'shalom', 'privet', 'sup', 'morning', 'evening', 'greeting'])) return { i: HELLO };
    const sim = similar(q);
    if (!unwritten && sim[0] && sim[0][1] >= 2.2) return { i: sim[0][0] };
    const follow = sim.filter(([i, s]) => s > 0 && chipped.includes(i)).slice(0, 3).map(([i]) => i);
    for (const d of [0, 3, 7]) if (follow.length < 3 && !follow.includes(d)) follow.push(d);
    return { i: NOT_FOUND, follow };
  };
}
