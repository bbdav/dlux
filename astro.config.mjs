// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';

// https://astro.build/config
export default defineConfig({
  site: 'https://dlux.ca',
  output: 'static',
  trailingSlash: 'ignore',
  integrations: [mdx(), sitemap()],
  build: {
    // Inline page CSS into the HTML <head> so it never blocks first render.
    inlineStylesheets: 'always',
  },
  image: {
    // Sharp is the default service; declared here for clarity.
    service: { entrypoint: 'astro/assets/services/sharp' },
  },
  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'hover',
  },
});
