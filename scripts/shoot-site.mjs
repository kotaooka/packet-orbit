import { createServer } from 'node:http';
import { readFile, rename, readdir, rm, mkdir } from 'node:fs/promises';
import { join, extname, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { buildWeb } from './build-web.mjs';
import { buildSite } from './build-site.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webm': 'video/webm' };
const mode = process.argv[2] ?? 'shots';

function serve(dir) {
  const s = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    try { const b = await readFile(join(dir, p)); res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }); res.end(b); } catch { res.writeHead(404); res.end(); }
  });
  return new Promise(r => s.listen(0, '127.0.0.1', () => r({ s, url: `http://127.0.0.1:${s.address().port}/` })));
}

const browser = await chromium.launch({ channel: 'msedge' });
if (mode === 'video') {
  const dir = join(root, 'dist/web-video');
  await buildWeb(dir);
  const { s, url } = await serve(dir);
  const tmp = join(root, 'dist/rec');
  await rm(tmp, { recursive: true, force: true }); await mkdir(tmp, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark', recordVideo: { dir: tmp, size: { width: 1280, height: 800 } } });
  const page = await ctx.newPage();
  await page.goto(url + '?demo=live');
  await page.waitForFunction(() => window.__po && document.body.classList.contains('ready'));
  await page.evaluate(() => window.__po.globe.ready);
  await page.waitForTimeout(2500);
  await page.mouse.move(500, 400); await page.mouse.down(); await page.mouse.move(380, 380, { steps: 40 }); await page.mouse.up();
  await page.waitForTimeout(1200);
  await page.locator('#appList button[data-app=discord]').click();
  await page.waitForTimeout(1800);
  await page.locator('#appList button[data-app=discord]').click();
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__po.globe.select('onedrive.exe|13.107.136.10'));
  await page.waitForTimeout(2600);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1200);
  await page.keyboard.press('2');
  await page.waitForTimeout(3200);
  await page.keyboard.press('3');
  await page.waitForTimeout(3200);
  await page.keyboard.press('1');
  await page.waitForTimeout(1500);
  await ctx.close();
  const [f] = await readdir(tmp);
  const raw = join(tmp, f);
  const webm = join(root, 'site/assets/demo.webm');
  const ff = (args) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...args]);
  ff(['-i', raw, '-an', '-c:v', 'libvpx-vp9', '-crf', '40', '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', webm]);
  ff(['-ss', '1', '-i', raw, '-vf', 'fps=8,scale=800:-1:flags=lanczos', '-c:v', 'libwebp', '-loop', '0', '-quality', '40', '-compression_level', '6', join(root, 'docs/images/demo.webp')]);
  ff(['-ss', '13', '-i', webm, '-frames:v', '1', '-q:v', '4', join(root, 'site/assets/app.jpg')]);
  s.close();
} else if (mode === 'scroll') {
  const dir = join(root, 'dist/site');
  await buildSite(dir);
  const { s, url } = await serve(dir);
  const tmp = join(root, 'dist/rec-site');
  await rm(tmp, { recursive: true, force: true }); await mkdir(tmp, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark', recordVideo: { dir: tmp, size: { width: 1280, height: 800 } } });
  const page = await ctx.newPage();
  await page.goto(url);
  await page.waitForFunction(() => window.__site && document.body.classList.contains('ready'));
  await page.evaluate(() => window.__site.globe.ready);
  await page.waitForTimeout(2500);
  const total = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  for (let y = 0; y <= total; y += 14) { await page.evaluate(v => window.scrollTo(0, v), y); await page.waitForTimeout(16); }
  await page.waitForTimeout(1000);
  await ctx.close();
  const [f] = await readdir(tmp);
  await mkdir(join(root, 'design/shots/site'), { recursive: true });
  await rename(join(tmp, f), join(root, 'design/shots/site/site-scroll.webm'));
  s.close();
} else {
  const dir = join(root, 'dist/site');
  await buildSite(dir);
  const { s, url } = await serve(dir);
  const out = join(root, 'design/shots/site');
  await mkdir(out, { recursive: true });
  for (const [name, vp, scheme, scrollTo] of [
    ['hero-1280-dark', [1280, 800], 'dark', null], ['hero-1280-light', [1280, 800], 'light', null],
    ['tour-1280-dark', [1280, 800], 'dark', '[data-step=detail]'], ['privacy-1280-light', [1280, 800], 'light', '#privacy'],
    ['how-1280-dark', [1280, 800], 'dark', '#how'], ['download-1280-dark', [1280, 800], 'dark', '#download'],
    ['hero-375-dark', [375, 812], 'dark', null], ['tour-375-light', [375, 812], 'light', '[data-step=color]'], ['how-375-light', [375, 812], 'light', '#how'],
  ]) {
    const page = await browser.newPage({ viewport: { width: vp[0], height: vp[1] }, colorScheme: scheme });
    await page.goto(url);
    await page.waitForFunction(() => window.__site && document.body.classList.contains('ready'));
    await page.evaluate(() => window.__site.globe.ready);
    await page.evaluate(() => document.fonts.ready);
    if (scrollTo) { await page.locator(scrollTo).first().scrollIntoViewIfNeeded(); await page.evaluate(sel => { const el = document.querySelector(sel); window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - innerHeight * 0.3, behavior: 'instant' }); }, scrollTo); }
    await page.waitForTimeout(1800);
    await page.screenshot({ path: join(out, `${name}.png`) });
    await page.close();
  }
  s.close();
}
await browser.close();
console.log('ok');
