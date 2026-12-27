import { defineConfig } from 'astro/config';
import { fileURLToPath } from 'node:url';
import mdx from '@astrojs/mdx';
import starlight from '@astrojs/starlight';
import { unified } from '@astrojs/markdown-remark';

import {
  polipagePreset,
  enforcePageShape,
  canonicalSlugs,
  PROFILES,
} from './src/preset/index.js';
import { withTheme } from './src/preset/theme/with-theme.js';
import { rehypeInlineCodeBreaks } from './src/preset/theme/inline-code-breaks.js';

// The preset lives at docs/src/preset/. It's vendored from the
// sdk-docs-preset reference repo; see docs/src/preset/README.md.
// The `@preset` alias is what every MDX file uses to import shared
// components (e.g. `@preset/components/ApiKeyCallout.astro`) and the
// shared CSS path (`@preset/styles/poli-page.css`).
const presetRoot = fileURLToPath(new URL('./src/preset', import.meta.url));
// The pages embed their code from the example app (`@example-app/...?raw`), whose build
// type-checks it.
const exampleAppRoot = fileURLToPath(new URL('../example-app', import.meta.url));

// This site has no home page (`/` redirects to the Install page), so the
// integration profile must not require `index.mdx`. The preset is vendored and
// not edited here: drop the requirement from the profile object at load time.
const requiredPages = PROFILES.integration.requiredPages;
requiredPages.splice(0, requiredPages.length, ...requiredPages.filter((page) => page !== 'index.mdx'));

// The page-set lint, with the integration profile. It goes in both places:
// `markdown.processor` lints `.md` pages, `mdx()` lints `.mdx` pages.
const lint = [enforcePageShape, [canonicalSlugs, { profile: 'integration' }]];

// The theme's plugin that keeps inline code chips whole and wraps tables so
// they can scroll. Like the lint, it goes in both places.
const rehypePlugins = [rehypeInlineCodeBreaks];

// Run `astro build` from this folder (`npm run build` in docs/): the preset
// and the lint read the pages from the working directory.
export default defineConfig({
  site: 'https://poli-page.github.io',
  base: '/nestjs',
  // The site has no home page: `/` opens on the Install page.
  redirects: { '/': '/nestjs/getting-started/install/' },
  vite: {
    resolve: {
      alias: { '@preset': presetRoot, '@example-app': exampleAppRoot },
    },
  },
  markdown: {
    processor: unified({ remarkPlugins: lint, rehypePlugins }),
  },
  integrations: [
    starlight(
      withTheme(
        polipagePreset({
          profile: 'integration',
          framework: 'NestJS',
          repo: 'poli-page/nestjs',
        }),
      ),
    ),
    // After starlight(), so Starlight uses this mdx() instead of its own.
    mdx({ optimize: true, gfm: true, remarkPlugins: lint, rehypePlugins }),
  ],
});
