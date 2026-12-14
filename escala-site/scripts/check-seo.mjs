// Runs after `astro build`. Fails the build when a page breaks the SEO rules in
// CLAUDE.md, when an internal link is dead, or when dist/ contains server code.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname;
const errors = [];
const walk = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const files = walk(dist);
const pages = files.filter((f) => f.endsWith('.html'));
const rel = (f) => '/' + relative(dist, f);

const exists = (urlPath) => {
  const clean = decodeURI(urlPath.split('#')[0].split('?')[0]);
  if (!clean || clean === '/') return existsSync(join(dist, 'index.html'));
  const p = join(dist, clean);
  if (existsSync(p) && statSync(p).isFile()) return true;
  return existsSync(join(p, 'index.html'));
};

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
let noindexPages = 0;
const linkTargets = new Map();

for (const f of pages) {
  const html = readFileSync(f, 'utf8');
  const name = rel(f);
  const err = (m) => errors.push(`${name}: ${m}`);
  const isNoindex = /<meta name="robots" content="noindex/.test(html);
  if (isNoindex) noindexPages++;

  if (!/<html lang="pt-BR"/.test(html)) err('missing lang="pt-BR"');
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1];
  if (!title) err('missing <title>');
  else if (decode(title).length >= 60) err(`title is ${decode(title).length} chars (limit 59): ${title}`);
  const desc = html.match(/<meta name="description" content="([^"]*)"/)?.[1];
  if (!desc) err('missing meta description');
  else if (decode(desc).length >= 155) err(`description is ${decode(desc).length} chars (limit 154)`);
  const canon = [...html.matchAll(/<link rel="canonical" href="([^"]*)"/g)].map((m) => m[1]);
  if (canon.length !== 1) err(`expected 1 canonical, found ${canon.length}`);
  else if (canon[0].includes('?')) err('canonical has a query string');
  else if (!canon[0].startsWith('https://guiadaescala.online/')) err(`canonical host: ${canon[0]}`);
  if ((html.match(/<h1[ >]/g) ?? []).length !== 1) err('expected exactly one <h1>');
  if (/hreflang/.test(html)) err('hreflang found (single language site)');
  const og = html.match(/<meta property="og:image" content="https:\/\/guiadaescala\.online([^"]*)"/)?.[1];
  if (!og) err('missing og:image');
  else if (!exists(og)) err(`og:image file missing: ${og}`);
  const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let hasCrumbs = false;
  for (const j of ld) {
    try {
      const o = JSON.parse(j);
      if (o['@type'] === 'BreadcrumbList') hasCrumbs = true;
    } catch {
      err('invalid JSON-LD');
    }
  }
  if (!hasCrumbs) err('missing BreadcrumbList JSON-LD');
  if (name.startsWith('/blog/') && /Article/.test(ld.join('')) === false && !name.includes('categoria') && name !== '/blog/index.html') err('article without Article JSON-LD');
  if (/\/escala\/[^/]+\/index\.html$/.test(name) && !/FAQPage/.test(ld.join(''))) err('tool page without FAQPage JSON-LD');
  if (!/Informação geral\. Confira o acordo ou convenção coletiva/.test(html) && !isNoindex) err('missing the legal disclaimer');

  for (const m of html.matchAll(/<a [^>]*href="(\/[^"]*)"/g)) {
    const href = decode(m[1]);
    if (href.startsWith('//')) continue;
    if (!exists(href)) err(`dead internal link ${href}`);
    const t = href.split('#')[0];
    linkTargets.set(t, (linkTargets.get(t) ?? 0) + 1);
  }
}

// Structure rules
for (const f of files) {
  const n = rel(f);
  if (/_worker\.js|\/functions\//.test(n)) errors.push(`server code in dist: ${n}`);
}
for (const must of ['/sitemap-index.xml', '/robots.txt', '/ads.txt', '/_headers', '/404.html', '/favicon.svg']) {
  if (!existsSync(join(dist, must))) errors.push(`dist is missing ${must}`);
}
const blogPages = pages.filter((f) => /\/blog\/[^/]+\/index\.html$/.test(rel(f)) && !rel(f).includes('categoria'));
for (const f of blogPages) {
  const html = readFileSync(f, 'utf8');
  if (!/href="\/escala\/[^"]+"/.test(html)) errors.push(`${rel(f)}: article has no link to a tool`);
}
for (const f of pages.filter((p) => /\/escala\/[^/]+\/index\.html$/.test(rel(p)))) {
  if (!/href="\/blog\/[^/"]+\/"/.test(readFileSync(f, 'utf8'))) errors.push(`${rel(f)}: tool page links to no article`);
}

console.log(`SEO check: ${pages.length} pages (${noindexPages} noindex), ${linkTargets.size} distinct internal link targets`);
if (errors.length) {
  console.error(`\n${errors.length} problem(s):\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log('SEO check passed');
