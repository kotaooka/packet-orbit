import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { join, extname, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { buildWeb } from '../../scripts/build-web.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const out = join(root, 'dist/web-test');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.txt': 'text/plain' };
let server, base, browser;

before(async () => {
  await buildWeb(out);
  server = createServer(async (req, res) => {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const p = join(out, path);
    try { const body = await readFile(p); res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'text/html; charset=utf-8' }); res.end(body); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch({ channel: 'msedge' });
});

after(async () => { await browser?.close(); server?.close(); });

async function open(demo, opts = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, ...opts });
  const requests = [];
  const errors = [];
  page.on('request', r => requests.push(r.url()));
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${base}?demo=${demo}`);
  await page.waitForFunction(() => window.__po && document.body.classList.contains('ready'));
  await page.evaluate(() => window.__po.globe.ready);
  return { page, requests, errors };
}

test('凡例を押すと他のアプリの弧が非表示になり、もう一度押すと戻る', async () => {
  const { page, errors } = await open('static');
  await page.locator('#appList button[data-app=steam]').click();
  await page.waitForTimeout(700);
  const hidden = await page.evaluate(() => {
    const g = window.__po.globe;
    return [...g.arcs.values()].filter(a => a.flow.app !== 'steam').every(a => a.shown < 0.05);
  });
  assert.ok(hidden);
  assert.equal(await page.locator('#appList button[data-app=steam]').getAttribute('aria-pressed'), 'true');
  await page.locator('#appList button[data-app=steam]').click();
  await page.waitForTimeout(700);
  const shown = await page.evaluate(() => [...window.__po.globe.arcs.values()].every(a => a.shown > 0.5));
  assert.ok(shown);
  assert.deepEqual(errors, []);
  await page.close();
});

test('弧を押すと詳細カードが開き Esc で閉じる', async () => {
  const { page } = await open('static');
  await page.evaluate(() => window.__po.globe.select('steam.exe|23.62.226.17'));
  await page.locator('#card.open').waitFor();
  const text = await page.locator('#card').innerText();
  assert.match(text, /Steam/);
  assert.match(text, /日本/);
  assert.match(text, /cache4-tyo1\.steamcontent\.com/);
  await page.keyboard.press('Escape');
  await page.locator('#card').waitFor({ state: 'hidden' });
  await page.close();
});

test('空のデータで「今は通信がありません」', async () => {
  const { page } = await open('empty');
  assert.ok(await page.locator('#empty').isVisible());
  assert.match(await page.locator('#empty').innerText(), /今は通信がありません/);
  await page.close();
});

test('フッターに v と版番号と GitHub のリンク', async () => {
  const { page } = await open('static');
  const version = (await readFile(join(root, 'VERSION'), 'utf8')).trim();
  assert.equal(await page.locator('#ver').innerText(), `v${version}`);
  assert.equal(await page.locator('#repo').getAttribute('href'), 'https://github.com/kotaooka/packet-orbit');
  await page.close();
});

test('出発点が未設定なら都市を選ぶ画面が出て、選ぶと setOrigin が送られる', async () => {
  const { page } = await open('first-run');
  await page.locator('#originDlg[open]').waitFor();
  await page.locator('#citySearch').fill('おおさか');
  assert.equal(await page.locator('#cityList button').count(), 0);
  await page.locator('#citySearch').fill('大阪');
  await page.locator('#cityList button[data-id=osaka]').click();
  const sent = await page.evaluate(() => window.__po.source.sent);
  assert.deepEqual(sent.find(m => m.type === 'setOrigin'), { type: 'setOrigin', id: 'osaka' });
  await page.locator('#geoDlg[open]').waitFor();
  await page.locator('#geoNo').click();
  assert.ok(await page.evaluate(() => window.__po.source.sent.some(m => m.type === 'geo' && m.action === 'decline')));
  assert.equal(await page.locator('#originName').innerText(), '大阪');
  await page.close();
});

test('読み込んだファイルがすべて同じ場所のもの', async () => {
  const { page, requests } = await open('live');
  await page.waitForTimeout(1500);
  const foreign = requests.filter(u => !u.startsWith(base));
  assert.deepEqual(foreign, []);
  await page.close();
});

test('設定でテーマを変えると setTheme が送られ画面に反映される', async () => {
  const { page } = await open('static', { colorScheme: 'dark' });
  await page.locator('#settingsBtn').click();
  await page.locator('#settings[open]').waitFor();
  await page.locator('label:has(input[name=theme][value=light])').click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
  assert.ok(await page.evaluate(() => window.__po.source.sent.some(m => m.type === 'setTheme' && m.theme === 'light')));
  await page.close();
});

test('最小の窓（960×600）で凡例とカードが重ならない', async () => {
  const { page } = await open('static', { viewport: { width: 960, height: 600 } });
  await page.evaluate(() => window.__po.globe.select('steam.exe|23.62.226.17'));
  await page.locator('#card.open').waitFor();
  await page.waitForTimeout(400);
  const [l, c] = await Promise.all([page.locator('#legend').boundingBox(), page.locator('#card').boundingBox()]);
  assert.ok(c.x + c.width <= l.x || c.y >= l.y + l.height, `legend ${JSON.stringify(l)} card ${JSON.stringify(c)}`);
  assert.ok(l.y + l.height <= 600 && c.y + c.height <= 600);
  await page.close();
});

test('初回の都市選びは Esc を 2 回押しても閉じない', async () => {
  const { page } = await open('first-run');
  await page.locator('#originDlg[open]').waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#originDlg').evaluate(d => d.open), true);
  await page.close();
});

test('通信量が変わって弧の太さが変わっても、弧は消えずに表示されたまま', async () => {
  const { page } = await open('static');
  await page.waitForTimeout(800);
  const shown = await page.evaluate(() => {
    const g = window.__po.globe;
    const flows = [...g.arcs.values()].map(a => a.flow);
    const target = flows.find(f => f.app === 'spotify');
    const before = g.arcs.get(target.id).level;
    g.update(flows.map(f => (f.id === target.id ? { ...f, down: f.down * 20 } : f)));
    const arc = g.arcs.get(target.id);
    return { before, after: arc.level, shown: arc.shown };
  });
  assert.notEqual(shown.after, shown.before);
  assert.ok(shown.shown > 0.5, JSON.stringify(shown));
  await page.close();
});
