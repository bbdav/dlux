/**
 * Site-wide constants. Single source for SEO defaults and content facets.
 */

export const SITE = {
  name: 'dlux',
  domain: 'https://dlux.ca',
  /** Title template: "<page> — David Babijaev" */
  titleTemplate: (page?: string) =>
    page ? `${page} — David Babijaev` : 'David Babijaev — Senior Product Designer',
  defaultTitle: 'David Babijaev — Senior Product Designer',
  description:
    'David Babijaev, senior product designer. Twenty years of research-led design for dense B2B software, design systems and AI products.',
  author: 'David Babijaev',
  locale: 'en_CA',
  ogImage: '/og-default.png',
  email: 'contact@dlux.ca',
  location: 'Bradford, ON · Greater Toronto Area',
} as const;

export const CATEGORIES = [
  'Design System',
  'SaaS',
  'Mobile',
  'IoT',
  'E-commerce',
  'Web',
] as const;

export type Category = (typeof CATEGORIES)[number];
