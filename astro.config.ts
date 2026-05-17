import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import preact from '@astrojs/preact';
import sitemap from '@astrojs/sitemap';
import robotsTxt from 'astro-robots-txt';
import tailwindcss from '@tailwindcss/vite';

// Public site URL. Used by @astrojs/sitemap, canonical <link>, OG URLs, and
// any place we emit absolute URLs. Set PUBLIC_SITE_URL in CI / .dev.vars; the
// fallback below is intentionally a placeholder so misconfigurations show up
// in build output instead of silently emitting wrong URLs.
const SITE_URL = process.env.PUBLIC_SITE_URL ?? 'https://example.com';

export default defineConfig({
  site: SITE_URL,
  adapter: cloudflare({
    prerenderEnvironment: 'node',
  }),
  integrations: [
    preact({ compat: true }),
    sitemap({
      filter: (page) => !page.includes('/admin/'),
    }),
    robotsTxt({
      sitemap: true,
      policy: [
        { userAgent: '*', allow: '/', disallow: ['/admin/', '/account/', '/api/'] },
      ],
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
  i18n: {
    defaultLocale: 'en',
    locales: ['en', 'zh'],
    routing: {
      prefixDefaultLocale: false,
    },
  },
});
