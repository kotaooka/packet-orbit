import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { buildSite } from '../../scripts/build-site.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const out = join(root, 'dist/site-test');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webm': 'video/webm' };
let server, base, browser;

before(async () => {
  await buildSite(out);
  server = createServer(async (req, res) => {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const p = join(out, path);
    try { const body = await readFile(p); res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }); res.end(body); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch({ channel: 'msedge' });
});

after(async () => { await browser?.close(); server?.close(); });

async function open(viewport) {
  const page = await browser.newPage({ viewport });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base);
  await page.waitForFunction(() => window.__site && document.body.classList.contains('ready'));
  await page.evaluate(() => window.__site.globe.ready);
  return { page, errors };
}

const centerOn = (page, selector) => page.evaluate(s => document.querySelector(s).scrollIntoView({ block: 'center', behavior: 'instant' }), selector);
const cardOpen = page => page.evaluate(() => !document.getElementById('card').hidden && document.getElementById('card').classList.contains('open'));

for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 812 }]) {
  test(`説明の 3 つ目で開いたカードは、下へ過ぎると閉じる（${viewport.width}px）`, async () => {
    const { page, errors } = await open(viewport);
    await centerOn(page, '[data-step=detail]');
    await page.waitForFunction(() => !document.getElementById('card').hidden && document.getElementById('card').classList.contains('open'));
    await centerOn(page, '#privacy');
    await page.waitForTimeout(500);
    assert.equal(await cardOpen(page), false);
    assert.equal(await page.evaluate(() => document.getElementById('leader').classList.contains('on')), false);
    await centerOn(page, '[data-step=detail]');
    await page.waitForFunction(() => !document.getElementById('card').hidden && document.getElementById('card').classList.contains('open'));
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(500);
    assert.equal(await cardOpen(page), false);
    assert.deepEqual(errors, []);
    await page.close();
  });
}
