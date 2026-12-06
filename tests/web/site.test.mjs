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
  { path: '', lang: 'ja', title: '見えるもの', down: '受信', country: 'シンガポール', other: 'en/' },
  { path: 'en/', lang: 'en', title: 'What you see', down: 'Down', country: 'Singapore', other: '' },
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

for (const [viewport, path] of [[{ width: 1280, height: 800 }, ''], [{ width: 375, height: 812 }, ''], [{ width: 1280, height: 800 }, 'en/']]) {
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
  const { page, errors } = await open({ width: 390, height: 844 }, '');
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

function jpegSize(buf) {
  for (let i = 2; i < buf.length;) {
    const marker = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if (marker >= 0xC0 && marker <= 0xC2) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}

for (const l of LANGS) {
  test(`${l.lang} のページに、SNS で共有したときのカードの情報がある`, async () => {
    const { page } = await open({ width: 1280, height: 800 }, l.path);
    const meta = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('meta[property^="og:"], meta[name^="twitter:"]')].map(m => [m.getAttribute('property') || m.name, m.content])));
    const pageUrl = `https://kotaooka.github.io/packet-orbit/${l.path}`;
    assert.equal(meta['og:url'], pageUrl);
    const file = l.lang === 'en' ? 'og.jpg' : 'og-ja.jpg';
    assert.equal(meta['og:image'], `https://kotaooka.github.io/packet-orbit/assets/${file}`);
    assert.equal(meta['og:image:width'], '1200');
    assert.equal(meta['og:image:height'], '630');
    assert.equal(meta['og:locale'], l.lang === 'en' ? 'en_US' : 'ja_JP');
    assert.equal(meta['twitter:card'], 'summary_large_image');
    assert.equal(meta['twitter:image'], meta['og:image']);
    for (const k of ['og:title', 'og:description', 'og:image:alt', 'twitter:title', 'twitter:description', 'og:site_name']) assert.ok(meta[k]?.length > 5, k);
    assert.ok(/[ぁ-んァ-ン]/.test(meta['og:description']) === (l.lang === 'ja'), 'ことばが合っている');
    assert.deepEqual(jpegSize(await readFile(join(out, 'assets', file))), { width: 1200, height: 630 });
    await page.close();
  });

  test(`${l.lang} のページの「リンクをコピー」で、そのページの URL がクリップボードに入る`, async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await ctx.newPage();
    await page.goto(base + l.path);
    await page.waitForFunction(() => window.__site && document.body.classList.contains('ready'));
    const btn = page.locator('#copyLink');
    const label = await btn.textContent();
    await btn.click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `https://kotaooka.github.io/packet-orbit/${l.path}`);
    assert.notEqual(await page.locator('#copyStatus').textContent(), '');
    assert.equal(await btn.textContent(), label);
    await ctx.close();
  });
}

test('スマホでは「リンクをコピー」で端末の共有メニューを開く', async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.addInitScript(() => { window.__shared = []; navigator.share = async d => { window.__shared.push(d); }; });
  await page.goto(base);
  await page.waitForFunction(() => window.__site && document.body.classList.contains('ready'));
  await page.locator('#copyLink').scrollIntoViewIfNeeded();
  await page.locator('#copyLink').tap();
  const shared = await page.evaluate(() => window.__shared);
  assert.equal(shared.length, 1);
  assert.equal(shared[0].url, 'https://kotaooka.github.io/packet-orbit/');
  await ctx.close();
});

test('前の日本語のページの URL（/ja/）は、日本語のページ（/）へ移る', async () => {
  const page = await browser.newPage();
  await page.goto(base + 'ja/#download');
  await page.waitForURL(u => new URL(u).pathname === new URL(base).pathname);
  assert.equal(new URL(page.url()).hash, '#download');
  await page.waitForFunction(() => window.__site && document.body.classList.contains('ready'));
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'ja');
  await page.close();
});
