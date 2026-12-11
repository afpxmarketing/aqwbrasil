import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { SITE } from './site.config.mjs';
import rehypeFiguras from './src/lib/rehype-figuras.mjs';

export default defineConfig({
  site: SITE.url,
  trailingSlash: 'always',
  integrations: [sitemap({ changefreq: 'hourly', priority: 0.7 })],
  build: { format: 'directory' },
  markdown: { rehypePlugins: [rehypeFiguras] },
});
