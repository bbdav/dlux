// Builds the plain-text knowledge base the chat's Claude fallback answers from.
// Runs before every build, so the function never knows more or less than the site says.
import { readFileSync, writeFileSync } from 'node:fs';

const chat = JSON.parse(readFileSync('src/data/chat.json', 'utf8'));
const profile = JSON.parse(readFileSync('src/data/profile.json', 'utf8'));
// Scripted gags and quips are not facts about David.
const SKIP = new Set([8, 9, 10, 11, 30, 31, 32, 33]);

const out = [];
out.push('# Written answers (David’s own words)');
chat.answers.forEach((a, i) => { if (!SKIP.has(i) && a.a) out.push(`## ${a.label}${a.q ? ` — ${a.q}` : ''}\n${a.a}`); });

out.push('# Roles, newest first');
profile.ROLES.forEach(([from, to, co, title, note]) => out.push(`- ${from}${to ? `–${to}` : ''}: ${co}, ${title}. ${note}`));
out.push('# What colleagues say');
profile.QUOTES_ALL.forEach(([q, who, role]) => out.push(`- “${q}” — ${who}, ${role}`));
for (const [k, label] of [['BELIEFS', 'How I work'], ['METHODS', 'Research methods'], ['AI_ROWS', 'AI in my work']]) {
  out.push(`# ${label}`);
  profile[k].forEach(([h, t]) => out.push(`- ${h}: ${t}`));
}
out.push('# Skills');
profile.SKILLS.forEach(([h, list]) => out.push(`- ${h}: ${list.join(', ')}`));
out.push('# Numbers');
profile.STATS.forEach(([n, t]) => out.push(`- ${n} ${t}`));

out.push('# Case studies');
for (const slug of chat.order) {
  const src = readFileSync(`src/content/work/${slug}.mdx`, 'utf8');
  const [, fm, body] = src.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  const meta = Object.fromEntries(fm.split('\n').map((l) => l.match(/^(\w+):\s*'?(.*?)'?$/)).filter(Boolean).map((m) => [m[1], m[2]]));
  const text = body
    .replace(/^import .*$/gm, '')
    .replace(/<[A-Z][\s\S]*?\/>/g, '') // self-closing components (figures, carousels)
    .replace(/<\/?[A-Za-z][^>]*>/g, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  out.push(`## [[${slug}]] ${meta.title} — ${meta.client}, ${meta.year}. Role: ${meta.role}.\n${meta.summary ?? ''}\n\n${text}`);
}

writeFileSync('src/data/ground.json', JSON.stringify({ text: out.join('\n\n'), slugs: chat.order }));
console.log(`ground.json: ${out.join('\n\n').length} chars`);
