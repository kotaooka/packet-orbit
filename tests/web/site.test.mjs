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

async function open(viewport, path = '') {
  const page = await browser.newPage({ viewport });
  const errors = [];
  const failed = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400) failed.push(r.url()); });
  page.errors = errors;
  page.failed = failed;
  await page.goto(base + path);
  await page.waitForFunction(() => window.__site && document.body.classList.contains('ready'));
  await page.evaluate(() => window.__site.globe.ready);
  return { page, errors };
}

const centerOn = (page, selector) => page.evaluate(s => document.querySelector(s).scrollIntoView({ block: 'center', behavior: 'instant' }), selector);
const LANGS = [
  { path: '', lang: 'en', title: 'What you see', down: 'Down', country: 'Singapore', other: 'ja/' },
  { path: 'ja/', lang: 'ja', title: '見えるもの', down: '受信', country: 'シンガポール', other: '' },
];

for (const l of LANGS) {
  test(`${l.lang} のページが読み込めて、カードの文言とことばの切り替えが合っている`, async () => {
    const { page, errors } = await open({ width: 1280, height: 800 }, l.path);
    assert.equal(await page.evaluate(() => document.documentElement.lang), l.lang);
    assert.equal(await page.locator('#seeTitle').textContent(), l.title);
    assert.equal(new URL(await page.locator('a.lang').evaluate(a => a.href)).pathname, new URL(base + l.other).pathname);
    assert.ok(await page.evaluate(() => window.__site.globe.ready.then(() => true)));
    await centerOn(page, '[data-step=detail]');
    await page.waitForFunction(() => !document.getElementById('card').hidden && document.getElementById('card').classList.contains('open'));
    const text = await page.locator('#card').textContent();
    assert.ok(text.includes(l.down), text);
    assert.ok(text.includes(l.country), text);
    assert.equal(await page.locator('#card .c-title').textContent(), 'singapore1234.discord.media');
    assert.deepEqual(page.failed, []);
    assert.deepEqual(errors, []);
    await page.close();
  });
}

const cardOpen = page => page.evaluate(() => !document.getElementById('card').hidden && document.getElementById('card').classList.contains('open'));

for (const [viewport, path] of [[{ width: 1280, height: 800 }, ''], [{ width: 375, height: 812 }, ''], [{ width: 1280, height: 800 }, 'ja/']]) {
  test(`説明の 3 つ目で開いたカードは、下へ過ぎると閉じる（${viewport.width}px、/${path}）`, async () => {
    const { page, errors } = await open(viewport, path);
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

test('スマホの幅では、本文が地球儀に重なる間は地球儀を薄くし、説明の間の空白を詰める', async () => {
  const { page, errors } = await open({ width: 390, height: 844 }, 'ja/');
  const op = () => page.evaluate(() => +getComputedStyle(document.getElementById('globe')).opacity);
  await page.waitForTimeout(1200);
  assert.ok(await op() > 0.9, `top ${await op()}`);
  await page.evaluate(() => { const r = document.querySelector('.lead').getBoundingClientRect(); window.scrollTo(0, scrollY + r.top - innerHeight * 0.3); });
  await page.waitForTimeout(400);
  assert.ok(await op() < 0.45, `over text ${await op()}`);
  await centerOn(page, '[data-step=color]');
  await page.waitForTimeout(400);
  assert.ok(await op() > 0.9, `tour ${await op()}`);
  const gaps = await page.evaluate(() => {
    const steps = [...document.querySelectorAll('.step')].map(e => e.getBoundingClientRect());
    const title = document.querySelector('.tour-title').getBoundingClientRect();
    return [steps[0].top - title.bottom, ...steps.slice(1).map((r, i) => r.top - steps[i].bottom)].map(g => g / innerHeight);
  });
  assert.ok(gaps.every(g => g <= 0.36), JSON.stringify(gaps));
  const pad = await page.evaluate(() => parseFloat(getComputedStyle(document.getElementById('privacy')).paddingTop));
  assert.ok(pad <= 64, String(pad));
  assert.deepEqual(errors, []);
  await page.close();
});
