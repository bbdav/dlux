import { getCollection, type CollectionEntry } from 'astro:content';
import chatData from '../data/chat.json';

export type WorkEntry = CollectionEntry<'work'>;

const isPublished = (e: WorkEntry) => e.data.draft !== true || import.meta.env.DEV;

/** All work entries, in the curated site order (chat.json), then `order`. Drafts only in dev. */
export async function getWork(): Promise<WorkEntry[]> {
  const entries = await getCollection('work', isPublished);
  const rank = (e: WorkEntry) => { const i = chatData.order.indexOf(e.id); return i < 0 ? 1000 + e.data.order : i; };
  return entries.sort((a, b) => rank(a) - rank(b));
}

/** The next project after `slug`, wrapping around the ordered list. */
export async function getNextProject(slug: string): Promise<WorkEntry | null> {
  const all = await getWork();
  if (all.length < 2) return null;
  const i = all.findIndex((e) => e.id === slug);
  if (i === -1) return null;
  return all[(i + 1) % all.length];
}

/** Display discipline line, falling back to the category facet. */
export const disciplineOf = (e: WorkEntry): string => e.data.tags ?? e.data.category;

import chat from '../data/chat.json';

export type WorkMeta = (typeof chat.works)[keyof typeof chat.works];

/** Display metadata (headline, tags, research) curated for the site. */
export const metaOf = (slug: string): WorkMeta => (chat.works as Record<string, WorkMeta>)[slug];

/** The opening paragraph of a case study, used as its lead. */
export function leadOf(e: WorkEntry): string {
  const body = (e.body ?? '').split('\n').filter((l) => !l.startsWith('import ')).join('\n').trim();
  const first = body.split(/\n\s*\n/).find((b) => b.trim() && !b.trim().startsWith('<') && !b.trim().startsWith('#')) ?? '';
  return first.replace(/\s+/g, ' ').trim();
}
