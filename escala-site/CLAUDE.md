# CLAUDE.md — Guia da Escala (guiadaescala.online)

## What this is
Guia da Escala is a free Brazilian Portuguese (pt-BR) tool site with a blog, at
https://guiadaescala.online. The user picks a shift pattern (12x36, 24x48, 5x2,
6x1, ...), a start date and start time, and gets a monthly and yearly calendar
they can view, print, save as PDF, export to .ics and share on WhatsApp.
Articles and question pages bring search traffic into the tool.
Revenue: Google AdSense. Audience: shift workers in Brazil (many in hospitals and
security), mostly on phones.

## Hard rules
- Fully static and client-side. Astro static output only: no SSR, no Astro
  adapter, no Worker script, no backend, no database, no login, no API calls.
- Hosting: Cloudflare Workers static assets serving dist/. wrangler.jsonc has
  "assets": { "directory": "./dist", "not_found_handling": "404-page" } and no "main".
- All calendar math runs in the browser in src/lib/engine.ts. Pure functions, no DOM.
- Tool content comes from src/data/*.json; articles from src/content/blog/*.md.
  Never hardcode a pattern, holiday, limit or article list in a component.
- All visible text in pt-BR. Code, comments and commit messages in English.
- Dates: plain YYYY-MM-DD strings and a small date helper; never rely on the
  browser time zone for day math (treat dates as UTC midnight). Times are local
  wall-clock HH:MM.
- Every calendar and every "direitos" article shows the legal disclaimer from
  src/data/site.json.
- Mobile first. No layout shift from ads (reserve ad slot height).

## Stack
- Astro (output: 'static', site: 'https://guiadaescala.online'), TypeScript
  strict, plain CSS (no UI framework).
- One interactive island: the calendar tool (vanilla TS, keep < 30 KB JS).
  Everything else ships zero JS.
- Blog: Astro content collection "blog" (glob loader over src/content/blog),
  schema in src/content.config.ts matching the front matter below.
- @astrojs/sitemap for sitemap-index.xml. Vitest for engine tests.
- public/_headers for cache headers (long cache for /_astro/*, short for HTML).

## Engine contract
- generateSchedule(pattern, startDate, startTime, rangeStart, rangeEnd)
  -> Day[] where Day = { date, status: 'work'|'rest'|'partial',
     shifts: [{ start: ISO, end, hours, night }], holiday?: Holiday }
- Patterns are cycles of blocks: { kind: 'work'|'rest', hours } (hour-based,
  e.g. 12x36) or { kind: 'work'|'rest', days } (day-based, e.g. 5x2).
- A shift that crosses midnight belongs to the day it starts.
- Night hours (src/lib/hours.ts), urban CLT rule (art. 73):
  night = { clockMinutes, reducedHours, extendedClockMinutes, extendedReducedHours }
  - clockMinutes: real minutes worked between 22:00 and 05:00.
  - reducedHours: clockMinutes / 52.5 (hora noturna reduzida of 52m30s),
    so 7 clock hours (22h-05h) = 8 CLT night hours.
  - extended*: the same, also counting minutes after 05:00 when the shift
    started inside the night period (TST Súmula 60, prorrogação).
  - Round only for display (to the minute); keep full precision in sums.
- weeklySummary(days, weekStartsOn=0) -> hours, rest days, and the legal limit
  for that week from src/data/limits.json (44 / 42 / 40 by date).
- Write tests first for: 12x36 across month and year ends, 24x48 from a mid-cycle
  start, 5x2 with a holiday, the 16 Dec 2026 limit change, and night hours:
  22:00-05:00 -> 420 clock min / 8 reduced h; 19:00-07:00 -> 420 clock min /
  8 reduced h, extended 540 clock min / 10.29 reduced h; 07:00-19:00 -> 0.

## Features (in this order)
1. Form: escala (pattern), first workday, start time, optional name/role label.
2. Month view with work/rest colors, holidays marked, Sundays marked. Night
   shifts carry a moon icon and the label "noturno (22h–05h)".
3. Year view (12 mini months) for the chosen year.
4. Summary per month: shifts, hours, Sundays and holidays worked, weeks over the
   limit, and a night-hours block:
   "Horas noturnas (22h–05h): 7h00 no relógio = 8h00 em hora noturna reduzida (52m30s)",
   with a toggle "Contar horas após 05h (prorrogação)" (default on) and a footnote
   explaining the 52m30s hour, the 20% minimum adicional noturno, that rural work
   uses other hours, and that 12x36 agreements may treat prorrogação differently
   (CLT art. 59-A).
5. Print / save as PDF via print CSS (A4, one month or the full year per page);
   the printed sheet includes the night-hours line.
6. Export .ics (RFC 5545, one VEVENT per shift, TZID America/Sao_Paulo),
   generated in the browser and downloaded as a Blob.
7. Share link (src/lib/url-state.ts): state in the URL query, e.g.
   /escala/12x36/?escala=12x36&inicio=2027-01-02&hora=07:00 (optional &nome=).
   On load, read and validate the params and rebuild the same calendar; ignore
   bad values and fall back to the form defaults. Update the URL with
   history.replaceState when the form changes.
8. "Compartilhar no WhatsApp" button beside PDF and .ics: opens
   https://wa.me/?text= + encodeURIComponent("Minha escala 12x36 de 2027: " +
   shareUrl). On phones also offer navigator.share when available. A "Copiar
   link" button as fallback.
9. Remember last inputs in localStorage (the URL params win when present).

## Pages
- From data: /escala/[pattern]/, /escala/[pattern]/[year]/, /perguntas/[slug]/,
  /feriados-2027/.
- From the blog collection: /blog/, /blog/[slug]/, /blog/categoria/[category]/.
- Static: /, /sobre/, /privacidade/, /contato/, /termos/, 404.
- Tool page: H1 with the keyword, the tool above the fold, then a short
  explanation, a worked example, FAQ (FAQPage JSON-LD), related patterns and
  2-3 related articles. Each pattern page has its own Open Graph title and image,
  so WhatsApp shows a good preview for shared links.
- Article page: H1, "Monte sua escala" box with the tool for its `tool` field
  near the top, body, updated date, author box, related articles (Article JSON-LD).

## Blog front matter (validate with zod in src/content.config.ts)
title, description, category (escalas | direitos | calendarios | rotina),
keyword, tool (pattern slug), related (pattern slugs), published, updated,
legalCheck (optional date, required for direitos).

## SEO rules
- lang="pt-BR", one canonical per page (without the share query params),
  sitemap, robots.txt, ads.txt.
- Title under 60 chars, meta description under 155 chars, from data or front
  matter. scripts/check-seo.mjs fails the build otherwise.
- No hreflang (single language). Breadcrumb JSON-LD on every page.
- Internal links: every article links to one tool; every tool links to articles.

## Commands
- npm run dev / npm run build / npm run test / npx wrangler deploy

## Done means
Build passes, tests pass, Lighthouse mobile >= 90 on /escala/12x36/ and on one
article, the printed A4 month fits on one page, a shared link rebuilds the same
calendar on another phone, and dist/ has no server code.

## Extra decisions (this repo)
- Look: "Papel e petróleo" — paper #FAF7F2, ink #1D2626, work teal #0F5E5C,
  rest sand #EFE6D6, holiday terracotta #C2502A, night navy #1E2A4A. Every state
  has colour AND a text label (colour-blind safe).
- Legal (direitos) content was compiled from public sources and is NOT reviewed
  by a lawyer; those pages show a visible banner saying so.
