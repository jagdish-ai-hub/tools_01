# Guia da Escala

Free pt-BR shift-calendar site (guiadaescala.online). Static Astro build served by Cloudflare Workers static assets. All calendar math runs in the browser. See `CLAUDE.md` for the project rules.

## Commands

```bash
npm install
npm run dev        # local dev server
npm run test       # Vitest engine tests
npm run build      # astro build + scripts/check-seo.mjs (fails on SEO rule violations)
npm run preview    # serve dist/ locally
```

## Deploy (Cloudflare)

Option A, from the CLI:

```bash
npm run build && npx wrangler deploy
```

Option B, Git integration: connect the repo in Cloudflare, set the root directory to `escala-site/`, build command `npm run build`, deploy command `npx wrangler deploy`.

Then attach the custom domain `guiadaescala.online` to the Worker.

## Before going live

- AdSense: fill `adsense.client` and the slot ids in `src/data/site.json`, and the publisher line in `public/ads.txt`. Ads are not rendered while `client` is empty.
- Microsoft Clarity: create a project at clarity.microsoft.com and paste its ID in `src/data/site.json` (`clarity.projectId`). Nothing loads while it is empty.
- Contact email: replace the placeholder `contato@guiadaescala.online` in `src/data/site.json` with a real inbox.
- 2027 holidays: `src/data/holidays-2027.json` follows the official list (Portaria MGI 10.334/2026). Add the 2028 list when it is published, usually at the end of December.
- Articles in the "direitos" category are not reviewed by a lawyer; they carry a visible banner. Review them and update `legalCheck` dates.

## Open Graph images

```bash
NODE_PATH=$(npm root -g) node scripts/make-og.cjs
```

Needs Playwright (global) with Chromium. Writes `public/og/*.png`.
