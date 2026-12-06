import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from './build-site.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = await buildSite(join(root, 'dist/og'));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const server = createServer(async (req, res) => {
  try {
    const p = join(out, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    res.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' }); res.end(await readFile(p));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ channel: 'msedge' });
for (const [path, file, tag] of [['en/', 'og.jpg', 'Free Windows app · Open source'], ['', 'og-ja.jpg', '無料の Windows アプリ・オープンソース']]) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, colorScheme: 'dark', deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:${server.address().port}/${path}`);
  await page.waitForFunction(() => window.__site && document.body.classList.contains('ready'));
  await page.addStyleTag({ content: `
    .hero h1:lang(ja) { font-size: 52px !important; line-height: 1.3 !important; }
    .nav, .stats, .try, .cta, .lead, .meta, .eyebrow { display: none !important; }
    .hero { min-height: 630px !important; padding: 0 0 0 72px !important; }
    .hero-copy { max-width: 500px !important; }
    .hero h1 { font-size: 58px !important; line-height: 1.14 !important; }
    .hero-copy::before { content: 'packet-orbit'; display: block; font: 600 28px Outfit, sans-serif; color: #B4B0FF; margin-bottom: 22px; }
    .hero-copy::after { content: '${tag}'; display: block; font: 500 20px Outfit, sans-serif; color: #A3A0D6; margin-top: 26px; }
  ` });
  await page.evaluate(async () => { const g = window.__site.globe; await g.cloudsReady; g.viewOffsetX = -0.24; g.resize(); });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: join(root, 'site/assets', file), type: 'jpeg', quality: 86 });
  await page.close();
}
await browser.close();
server.close();
console.log('site/assets/og.jpg, og-ja.jpg');
