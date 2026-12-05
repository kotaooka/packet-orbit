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

const visibleArcs = page => page.evaluate(() => [...window.__po.globe.arcs.values()].filter(a => window.__po.globe.visible(a)).map(a => a.id).sort());

test('カードの見出しはホスト名で、その下に国と都市。ホスト名が無ければ IP アドレス、長くてもはみ出さない', async () => {
  const { page, errors } = await open('static');
  await page.evaluate(() => window.__po.globe.select('steam.exe|23.62.226.17'));
  await page.locator('#card.open').waitFor();
  assert.equal(await page.locator('#card .c-title').innerText(), 'cache4-tyo1.steamcontent.com');
  assert.match(await page.locator('#card .c-place').innerText(), /日本\s*Osaka/);
  await page.evaluate(() => window.__po.globe.select('chrome.exe|192.168.1.20'));
  await page.waitForFunction(() => document.querySelector('#card .c-title')?.textContent === '192.168.1.20');
  assert.match(await page.locator('#card .c-place').innerText(), /同じネットワーク/);
  const long = 'a1234567890-b1234567890-c1234567890-d1234567890.example.com';
  await page.evaluate(h => { const s = window.__po.source; s.flows[3].host = h; s.emitSnapshot(); window.__po.globe.select('steam.exe|23.62.226.17'); }, long);
  await page.waitForFunction(h => document.querySelector('#card .c-title')?.textContent === h, long);
  const fit = await page.locator('#card').evaluate(c => c.scrollWidth <= c.clientWidth);
  assert.ok(fit);
  assert.deepEqual(errors, []);
  await page.close();
});

test('カードに直近の折れ線・通算の量・つながっている時間・運営元・プロセスの情報が出る', async () => {
  const { page, errors } = await open('live');
  await page.evaluate(() => window.__po.globe.select('chrome.exe|142.250.196.110'));
  await page.locator('#card.open').waitFor();
  await page.waitForTimeout(3200);
  const pts = await page.locator('#card .spark path.down').getAttribute('d');
  assert.ok(pts.split(/[ML]/).filter(Boolean).length >= 3, pts);
  const text = await page.locator('#card').innerText();
  assert.match(text, /通算の受信/);
  assert.match(text, /つながっている時間\s*\d+ 分/);
  assert.match(text, /AS15169 Google LLC/);
  await page.waitForFunction(() => /chrome\.exe/.test(document.querySelector('#card .c-path')?.textContent ?? ''));
  assert.match(await page.locator('#card').innerText(), /Google LLC/);
  assert.match(await page.locator('#card').innerText(), /11234/);
  await page.locator('#card .c-reveal').click();
  assert.deepEqual(await page.evaluate(() => window.__po.source.revealed), ['chrome.exe|142.250.196.110']);
  assert.ok(await page.evaluate(() => window.__po.source.sent.some(m => m.type === 'procInfo' && m.id === 'chrome.exe|142.250.196.110')));
  assert.deepEqual(errors, []);
  await page.close();
});

test('署名の無い実行ファイルは「署名なし」と出る', async () => {
  const { page } = await open('static');
  await page.evaluate(() => window.__po.globe.select('discord.exe|66.22.231.40'));
  await page.waitForFunction(() => /署名なし/.test(document.querySelector('#card')?.textContent ?? ''));
  await page.close();
});

test('コピーのボタンで IP アドレスがクリップボードに入る', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  const page = await ctx.newPage();
  await page.goto(`${base}?demo=static`);
  await page.waitForFunction(() => window.__po && document.body.classList.contains('ready'));
  await page.evaluate(() => window.__po.globe.ready);
  await page.evaluate(() => window.__po.globe.select('steam.exe|23.62.226.17'));
  await page.locator('#card.open').waitFor();
  await page.locator('#card button[data-copy="ip"]').click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '23.62.226.17');
  await ctx.close();
});

test('検索で当てはまる弧だけが残って件数が出て、凡例の絞り込みと同時に効き、Esc で消える', async () => {
  const { page } = await open('static');
  await page.keyboard.press('Control+f');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'search');
  await page.keyboard.type('steam');
  await page.waitForTimeout(200);
  assert.deepEqual(await visibleArcs(page), ['steam.exe|23.62.226.17', 'steamwebhelper.exe|23.59.200.146']);
  assert.match(await page.locator('#searchCount').innerText(), /2 件/);
  await page.locator('#search').fill('github');
  await page.locator('#appList button[data-app=chrome]').click();
  await page.waitForTimeout(200);
  assert.deepEqual(await visibleArcs(page), ['chrome.exe|20.27.177.113']);
  await page.locator('#search').fill('ireland');
  await page.waitForTimeout(200);
  assert.deepEqual(await visibleArcs(page), []);
  await page.locator('#search').focus();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#search').inputValue(), '');
  assert.equal((await visibleArcs(page)).every(id => id.startsWith('chrome.exe')), true);
  await page.close();
});

test('凡例のアプリを押すと詳細が開き、相手が量の順に並び、行を押すと詳細カードが開く', async () => {
  const { page } = await open('static');
  await page.locator('#appList button[data-app=chrome]').click();
  await page.locator('#appDetail').waitFor();
  const ids = await page.locator('#appDetail [data-id]').evaluateAll(els => els.map(e => e.dataset.id));
  assert.deepEqual(ids, ['chrome.exe|142.250.196.110', 'chrome.exe|104.18.32.47', 'chrome.exe|20.27.177.113', 'chrome.exe|192.168.1.20']);
  assert.match(await page.locator('#appDetail').innerText(), /4 件/);
  assert.match(await page.locator('#appDetail').innerText(), /日本/);
  await page.locator('#appDetail [data-id="chrome.exe|104.18.32.47"]').click();
  await page.locator('#card.open').waitFor();
  assert.equal(await page.locator('#card .c-title').innerText(), 'api.example-ai.com');
  await page.locator('#appList button[data-app=chrome]').click();
  await page.locator('#appDetail').waitFor({ state: 'hidden' });
  await page.close();
});

test('国を押すとその国の一覧が出て、弧の無い国では「ありません」と出て、Esc で閉じる', async () => {
  const { page } = await open('static');
  await page.waitForFunction(() => window.__po.countries?.length > 100);
  const pick = (lat, lon) => page.evaluate(([lat, lon]) => window.__po.globe.listeners.country.forEach(fn => fn({ lat, lon })), [lat, lon]);
  await pick(36, 138);
  await page.locator('#countryView').waitFor();
  const t = await page.locator('#countryView').innerText();
  assert.match(t, /日本/);
  assert.equal(await page.locator('#countryView [data-id]').count(), 3);
  assert.ok(await page.evaluate(() => !!window.__po.globe.highlight));
  await pick(39, -98);
  await page.waitForFunction(() => document.querySelectorAll('#countryView [data-id]').length === 3);
  await pick(-82, 30);
  await page.waitForFunction(() => /この国との通信はありません/.test(document.querySelector('#countryView')?.textContent ?? ''));
  await page.keyboard.press('Escape');
  await page.locator('#countryView').waitFor({ state: 'hidden' });
  assert.ok(await page.evaluate(() => !window.__po.globe.highlight));
  await page.close();
});

test('ランキングは相手・国・アプリの上位を量の順に出し、行を押すと対応するものが開く', async () => {
  const { page } = await open('static');
  await page.locator('#rankBtn').click();
  await page.locator('#rankView').waitFor();
  const first = () => page.locator('#rankView .rank-row').first().innerText();
  assert.match(await first(), /googlevideo/);
  assert.ok(await page.locator('#rankView .rank-row').count() <= 10);
  await page.locator('#rankView label:has(input[value=country])').click();
  assert.match(await first(), /日本/);
  await page.locator('#rankView label:has(input[value=total])').click();
  await page.locator('#rankView label:has(input[value=app])').click();
  assert.match(await first(), /Chrome|Steam/);
  await page.locator('#rankView label:has(input[value=now])').click();
  assert.match(await first(), /Chrome/);
  await page.locator('#rankView .rank-row').first().click();
  await page.locator('#appDetail').waitFor();
  assert.equal(await page.locator('#rankView').isVisible(), false);
  await page.locator('#rankBtn').click();
  await page.locator('#rankView label:has(input[value=peer])').click();
  await page.locator('#rankView .rank-row').first().click();
  await page.locator('#card.open').waitFor();
  assert.match(await page.locator('#card .c-title').innerText(), /googlevideo/);
  await page.close();
});

test('一時停止の間は画面が変わらず、再開すると今の状態に戻る', async () => {
  const { page } = await open('live');
  await page.waitForTimeout(1200);
  await page.locator('#stage').focus();
  await page.keyboard.press(' ');
  await page.locator('#pausedTag').waitFor();
  assert.equal(await page.locator('#pauseBtn').getAttribute('aria-pressed'), 'true');
  const a = await page.locator('#totDown').innerText();
  await page.waitForTimeout(2200);
  assert.equal(await page.locator('#totDown').innerText(), a);
  await page.locator('#pauseBtn').click();
  await page.locator('#pausedTag').waitFor({ state: 'hidden' });
  await page.waitForTimeout(1200);
  assert.notEqual(await page.locator('#totDown').innerText(), a);
  await page.close();
});

test('書き出しの CSV と PNG で exportNow が送られ、保存した場所が出る', async () => {
  const { page } = await open('static');
  await page.locator('#exportBtn').click();
  await page.locator('#exportMenu button[data-format=csv]').click();
  await page.waitForFunction(() => /packet-orbit-.*\.csv/.test(document.querySelector('#notice')?.textContent ?? ''));
  await page.locator('#exportBtn').click();
  await page.locator('#exportMenu button[data-format=png]').click();
  const sent = await page.evaluate(() => window.__po.source.sent.filter(m => m.type === 'exportNow').map(m => m.format));
  assert.deepEqual(sent, ['csv', 'png']);
  await page.close();
});

test('960×600 で上の帯のボタンが重ならずに収まり、パネルとカードも重ならない', async () => {
  const { page } = await open('static', { viewport: { width: 960, height: 600 } });
  const boxes = await page.evaluate(() => [...document.querySelectorAll('.bar > *, .bar-end > *')].filter(e => e.offsetParent && !e.classList.contains('bar-end')).map(e => { const r = e.getBoundingClientRect(); return { id: e.id || e.className, l: r.left, r: r.right, t: r.top, b: r.bottom }; }));
  for (const b of boxes) assert.ok(b.l >= 0 && b.r <= 960, JSON.stringify(b));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    assert.ok(a.r <= b.l + 0.5 || b.r <= a.l + 0.5 || a.b <= b.t || b.b <= a.t, `${JSON.stringify(a)} ${JSON.stringify(b)}`);
  }
  await page.locator('#rankBtn').click();
  await page.evaluate(() => window.__po.globe.select('steam.exe|23.62.226.17'));
  await page.locator('#card.open').waitFor();
  await page.waitForTimeout(400);
  const [l, c] = await Promise.all([page.locator('#legend').boundingBox(), page.locator('#card').boundingBox()]);
  assert.ok(c.x + c.width <= l.x || c.y >= l.y + l.height, `legend ${JSON.stringify(l)} card ${JSON.stringify(c)}`);
  await page.close();
});
