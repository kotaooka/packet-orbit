import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { buildWeb } from './build-web.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist/web-shot');
const shots = join(root, 'design/shots/app');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2' };
await buildWeb(out);
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  try { const b = await readFile(join(out, p)); res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }); res.end(b); } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'msedge' });
const cases = [
  ['dark', 'static', { colorScheme: 'dark' }, true],
  ['light', 'static', { colorScheme: 'light' }, true],
  ['min-960', 'static', { colorScheme: 'dark', viewport: { width: 960, height: 600 } }, true],
  ['reduced-motion', 'static', { colorScheme: 'dark', reducedMotion: 'reduce' }, false],
  ['first-run', 'first-run', { colorScheme: 'dark' }, false],
  ['empty', 'empty', { colorScheme: 'light' }, false],
  ['settings', 'nogeo', { colorScheme: 'dark' }, 'settings'],
];
for (const [name, demo, opts, extra] of cases) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, ...opts });
  await page.goto(`${base}?demo=${demo}`);
  await page.waitForFunction(() => window.__po && document.body.classList.contains('ready'));
  await page.evaluate(() => window.__po.globe.ready);
  await page.evaluate(() => document.fonts.ready);
  if (extra === true) { await page.evaluate(() => window.__po.globe.select('steam.exe|23.62.226.17')); }
  if (extra === 'settings') { await page.keyboard.press('Escape'); await page.locator('#geoNo').click().catch(() => {}); await page.locator('#settingsBtn').click(); }
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(shots, `${name}.png`) });
  await page.close();
}
await browser.close();
server.close();
console.log('ok');
