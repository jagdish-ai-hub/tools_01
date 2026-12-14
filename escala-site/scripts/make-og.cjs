// Generates the 1200x630 Open Graph images in public/og/ (run once, commit the PNGs):
//   NODE_PATH=$(npm root -g) node scripts/make-og.cjs
// Needs Playwright (a dev-time tool only; the site build does not use it).
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const root = path.resolve(__dirname, '..');
const patterns = JSON.parse(fs.readFileSync(path.join(root, 'src/data/patterns.json'), 'utf8'));
const font = (f) => 'file://' + path.join(root, 'node_modules/@fontsource-variable', f);
const FRAUNCES = font('fraunces/files/fraunces-latin-wght-normal.woff2');
const SANS = font('source-sans-3/files/source-sans-3-latin-wght-normal.woff2');

// 14 days of a pattern as work/rest cells (day-level, first shift at 07:00 on day 0)
function strip(p) {
  const cells = [];
  if (p.unit === 'hours') {
    const total = p.cycle.reduce((n, b) => n + b.hours, 0);
    const starts = [];
    let off = 0;
    for (const b of p.cycle) { if (b.kind === 'work') starts.push(off); off += b.hours; }
    for (let d = 0; d < 14; d++) {
      let work = false;
      for (let k = -1; k < 20 && !work; k++) for (const s of starts) {
        const h = 7 + k * total + s;
        if (Math.floor(h / 24) === d && h >= 0) work = true;
      }
      cells.push(work);
    }
  } else {
    const len = p.cycle.reduce((n, b) => n + b.days, 0);
    for (let d = 0; d < 14; d++) {
      let pos = d % len, work = false;
      for (const b of p.cycle) { if (pos < b.days) { work = b.kind === 'work'; break; } pos -= b.days; }
      cells.push(work);
    }
  }
  return cells;
}

const page = ({ eyebrow, title, sub, cells }) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:F;src:url(${FRAUNCES});font-weight:100 900}
@font-face{font-family:S;src:url(${SANS});font-weight:200 900}
*{box-sizing:border-box}body{margin:0;width:1200px;height:630px;background:#FAF7F2;color:#1D2626;font-family:S;position:relative;overflow:hidden}
.band{position:absolute;left:0;right:0;top:0;height:22px;background:repeating-linear-gradient(90deg,#0F5E5C 0 48px,#EFE6D6 48px 192px)}
.wrap{position:absolute;left:72px;right:72px;top:92px}
.eyebrow{font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#0F5E5C;font-size:26px}
h1{font-family:F;font-weight:600;font-size:${title.length > 26 ? 84 : title.length > 22 ? 92 : 112}px;line-height:1.02;letter-spacing:-.02em;margin:18px 0 22px}
.sub{font-size:36px;line-height:1.3;color:#566260;max-width:900px}
.strip{position:absolute;left:72px;right:72px;bottom:118px;display:flex;gap:8px}
.strip i{flex:1;height:44px;border-radius:8px;background:#EFE6D6}.strip i.w{background:#0F5E5C}
.brand{position:absolute;left:72px;bottom:42px;display:flex;align-items:center;gap:16px;font-family:F;font-weight:600;font-size:38px}
.mark{width:54px;height:54px;border-radius:14px;background:#0F5E5C;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,1fr);gap:6px;padding:11px}
.mark b{background:#FAF7F2;border-radius:3px}.mark b.d{opacity:.3}
.url{position:absolute;right:72px;bottom:50px;font-size:30px;font-weight:600;color:#566260}
</style></head><body><div class="band"></div>
<div class="wrap"><div class="eyebrow">${eyebrow}</div><h1>${title}</h1><div class="sub">${sub}</div></div>
<div class="strip">${cells.map((w) => `<i class="${w ? 'w' : ''}"></i>`).join('')}</div>
<div class="brand"><span class="mark"><b></b><b class="d"></b><b></b><b class="d"></b><b></b><b class="d"></b><b></b><b class="d"></b><b></b></span>Guia da Escala</div>
<div class="url">guiadaescala.online</div></body></html>`;

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  const tab = await ctx.newPage();
  const jobs = [
    { file: 'default', eyebrow: 'Calendário grátis', title: 'Gerador de escala de trabalho', sub: '12x36, 24x48, 5x2, 6x1 e mais. Imprima, salve em PDF ou envie no WhatsApp.', cells: strip(patterns[0]) },
    ...patterns.map((p) => ({ file: p.slug, eyebrow: 'Escala de trabalho 2027', title: p.name, sub: `${p.cycleLabel}. Monte seu calendário grátis.`, cells: strip(p) })),
  ];
  for (const j of jobs) {
    const tmp = path.join(os.tmpdir(), `og-${j.file}.html`);
    fs.writeFileSync(tmp, page(j));
    await tab.goto('file://' + tmp, { waitUntil: 'load' });
    await tab.evaluate(() => document.fonts.ready);
    await tab.screenshot({ path: path.join(root, 'public/og', `${j.file}.png`) });
  }
  await browser.close();
  console.log('wrote', jobs.length, 'images');
})();
