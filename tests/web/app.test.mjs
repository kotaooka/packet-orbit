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
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.txt': 'text/plain', '.jpg': 'image/jpeg' };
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
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'ja-JP', ...opts });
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

test('設定に運営元のデータと部品のライセンスを表示する', async () => {
  const { page } = await open('static');
  await page.locator('#settingsBtn').click();
  await page.locator('#settings[open]').waitFor();
  const text = await page.locator('#settings').innerText();
  for (const s of ['IP to ASN Lite', 'CC BY 4.0', 'three.js', 'd3-sankey', 'BSD-3-Clause', 'Natural Earth', 'SQLite']) assert.ok(text.includes(s), s);
  const geo = await page.locator('#geoDlg').evaluate(d => d.textContent);
  assert.match(geo, /運営元のデータ（約 5 MB）/);
  const lic = await (await fetch(`${base}licenses.txt`)).text();
  for (const s of ['d3-sankey 0.12.3', 'd3-array 2.12.1', 'd3-array 3.2.5', 'three 0.187.0', 'Mike Bostock', 'SIL OPEN FONT LICENSE']) assert.ok(lic.includes(s), s);
  await page.close();
});

test('カードの見出しは点やハイフンの後ろで折り返し、コピーのボタンは 24px 以上', async () => {
  const { page } = await open('static', { viewport: { width: 960, height: 600 } });
  await page.evaluate(() => window.__po.globe.select('chrome.exe|142.250.196.110'));
  await page.locator('#card.open').waitFor();
  assert.match(await page.locator('.c-title').innerHTML(), /googlevideo\.<wbr>com/);
  assert.equal(await page.locator('.c-title').evaluate(e => getComputedStyle(e).wordBreak), 'normal');
  for (const b of await page.locator('#card .copy').all()) {
    const r = await b.boundingBox();
    assert.ok(r.width >= 24 && r.height >= 24, JSON.stringify(r));
  }
  await page.close();
});

test('記録が空で始まっても、記録ができるとタイムラインが出る', async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.clock.install();
  await page.goto(`${base}?demo=live`);
  await page.waitForFunction(() => window.__po && document.body.classList.contains('ready'));
  const kept = await page.evaluate(() => { const s = window.__po.source; window.__kept = s.history; s.onHistory({ action: 'clear' }); return window.__kept.length; });
  assert.ok(kept > 0);
  await page.waitForFunction(() => document.getElementById('timeline').hidden);
  await page.evaluate(() => { window.__po.source.history = window.__kept; });
  await page.clock.fastForward(31000);
  await page.waitForFunction(() => !document.getElementById('timeline').hidden, null, { timeout: 5000 });
  await page.close();
});

test('アプリ一覧はアプリの数が変わっても高さが変わらず、名前・件数・通信量で並べ替えられる', async () => {
  const { page, errors } = await open('static');
  const legend = page.locator('#legend');
  await legend.waitFor();
  const h0 = (await legend.boundingBox()).height;
  const names = () => page.locator('#appList .app').evaluateAll(bs => bs.map(b => b.dataset.app));
  const all = await names();
  assert.ok(all.length >= 4);
  await page.evaluate(() => { const s = window.__po.source; window.__all = s.flows; const keep = new Set([...new Set(s.flows.map(f => f.app))].slice(0, 2)); s.flows = s.flows.filter(f => keep.has(f.app)); s.emitSnapshot(); });
  await page.waitForFunction(() => document.querySelectorAll('#appList .app').length === 2);
  assert.equal((await legend.boundingBox()).height, h0);
  await page.evaluate(() => { const s = window.__po.source; s.flows = window.__all; s.emitSnapshot(); });
  await page.locator('#legend input[name=appSort][value=name]').check({ force: true });
  const byName = await page.locator('#appList .app .nm').evaluateAll(ns => ns.map(n => n.firstChild.textContent));
  assert.deepEqual(byName, [...byName].sort((a, b) => a.localeCompare(b, 'ja')));
  assert.equal(await page.evaluate(() => window.__po.source.sent.filter(m => m.type === 'setAppSort').at(-1)?.sort), 'name');
  await page.locator('#legend input[name=appSort][value=count]').check({ force: true });
  const counts = await page.locator('#appList .app small').evaluateAll(ns => ns.map(n => parseInt(n.textContent)));
  assert.deepEqual(counts, [...counts].sort((a, b) => b - a));
  assert.equal((await legend.boundingBox()).height, h0);
  assert.deepEqual(errors, []);
  await page.close();
});

test('ランキングの「期間」は記録から期間の合計を出し、期間を変えると出し直す', async () => {
  const { page, errors } = await open('static');
  await page.locator('#rankBtn').click();
  await page.locator('#rankView').waitFor();
  assert.equal(await page.locator('#rankPeriod').isVisible(), false);
  await page.locator('input[name=rankMode][value=period]').check({ force: true });
  await page.locator('#rankPeriod').waitFor();
  const last = () => page.evaluate(() => window.__po.source.sent.filter(m => m.type === 'history' && m.action === 'totals').at(-1));
  const m1 = await last();
  const now = await page.evaluate(() => Date.now());
  assert.ok(Math.abs(m1.to - now) < 60000 && Math.abs(m1.to - m1.from - 3600000) < 1000, JSON.stringify(m1));
  await page.waitForFunction(() => document.querySelectorAll('#rankList .rank-row').length > 0);
  const vals = await page.locator('#rankList .rt').allInnerTexts();
  assert.ok(vals.every(v => /B$/.test(v.replace(/\s/g, '')) && !v.includes('/s')), vals.join(','));
  assert.match(await page.locator('#rankRange').innerText(), /〜/);
  await page.locator('input[name=rankBy][value=app]').check({ force: true });
  await page.waitForFunction(() => document.querySelector('#rankList .rank-row')?.dataset.kind === 'app');
  await page.locator('input[name=rankPeriod][value="7d"]').check({ force: true });
  const m2 = await last();
  assert.ok(Math.abs(m2.to - m2.from - 7 * 86400000) < 1000, JSON.stringify(m2));
  await page.locator('input[name=rankMode][value=now]').check({ force: true });
  assert.equal(await page.locator('#rankPeriod').isVisible(), false);
  assert.deepEqual(errors, []);
  await page.close();
});

test('アイコンだけのボタンはすべて説明が出て、役割の違うボタンは形も違い、タイムラインに「いま」が 2 つ並ばない', async () => {
  const { page } = await open('static');
  await page.locator('#timeline').waitFor();
  await page.waitForFunction(() => window.__po.tl.bins.length > 0);
  const icons = await page.locator('button.pill.icon, .views label').evaluateAll(bs => bs.map(b => ({ id: b.id || b.title, title: b.title, svg: b.querySelector('svg')?.innerHTML })));
  for (const b of icons) assert.ok(b.title, b.id);
  const svgs = icons.filter(b => b.id !== 'tlPlay' && b.id !== 'pauseBtn').map(b => b.svg);
  assert.equal(new Set(svgs).size, svgs.length);
  assert.equal(await page.locator('#tlTime').innerText(), 'いま');
  assert.notEqual(await page.locator('#tlEnd').innerText(), 'いま');
  await page.close();
});

test('記録中の印は画面の右下の行に出て、地球儀の上に重ならない', async () => {
  const { page } = await open('static');
  await page.locator('#recTag').waitFor();
  assert.equal(await page.locator('.foot #recTag').count(), 1);
  const r = await page.locator('#recTag').boundingBox();
  assert.ok(r.x > 640 && r.y > 700, JSON.stringify(r));
  await page.close();
});

test('記録が短いあいだも、タイムラインの区切りは記録の間隔（10 秒）の倍数にする', async () => {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1000 } });
  await page.clock.install();
  await page.goto(`${base}?demo=live`);
  await page.waitForFunction(() => window.__po && document.body.classList.contains('ready') && !document.getElementById('timeline').hidden);
  await page.evaluate(() => {
    const po = window.__po;
    window.__sent = [];
    const send = po.source.send.bind(po.source);
    po.source.send = m => { window.__sent.push(m); return send(m); };
    const now = Math.floor(Date.now() / 10000) * 10000;
    po.state.history.first = now - 150000;
    po.state.history.last = now;
  });
  await page.clock.fastForward(31000);
  const m = await page.evaluate(() => window.__sent.filter(x => x.type === 'history' && x.action === 'timeline').at(-1));
  assert.ok(m);
  const size = (m.to - m.from) / m.bins;
  assert.ok(Number.isInteger(size / 10000) && size >= 10000, JSON.stringify(m));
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

test('1・2・3 と切り替えのボタンで地球儀・地図・流れの図を切り替え、setView が送られ、前回の表示で開く', async () => {
  const { page, errors } = await open('static');
  await page.keyboard.press('2');
  assert.equal(await page.locator('#mapStage').isVisible(), true);
  assert.equal(await page.locator('#stage').isVisible(), false);
  await page.locator('label:has(input[name=view][value=flow])').click();
  assert.equal(await page.locator('#flowStage').isVisible(), true);
  await page.keyboard.press('1');
  assert.equal(await page.locator('#stage').isVisible(), true);
  assert.deepEqual(await page.evaluate(() => window.__po.source.sent.filter(m => m.type === 'setView').map(m => m.view)), ['map', 'flow', 'globe']);
  await page.evaluate(() => { const s = window.__po.source; s.view = 'map'; s.emitState(); });
  assert.equal(await page.locator('#mapStage').isVisible(), true);
  assert.equal(await page.locator('input[name=view][value=map]').isChecked(), true);
  assert.deepEqual(errors, []);
  await page.close();
});

test('地図は地球儀と同じ太さで弧を描き、弧を押すとカード、国を押すと一覧、検索も効く', async () => {
  const { page, errors } = await open('static');
  await page.keyboard.press('2');
  await page.waitForFunction(() => window.__po.countries?.length > 100);
  await page.waitForTimeout(600);
  const same = await page.evaluate(() => {
    const { globe, views } = window.__po;
    return [...globe.arcs.keys()].every(id => views.map.arcs.get(id)?.level === globe.arcs.get(id).level) && views.map.arcs.size === globe.arcs.size;
  });
  assert.ok(same);
  const p = await page.evaluate(() => {
    const m = window.__po.views.map;
    const a = m.arcs.get('discord.exe|66.22.231.40');
    const q = m.bez(a, 0.7);
    const r = m.canvas.getBoundingClientRect();
    return { x: r.left + q[0], y: r.top + q[1] };
  });
  await page.mouse.click(p.x, p.y);
  await page.locator('#card.open').waitFor();
  assert.equal(await page.locator('#card .c-title').innerText(), 'singapore1234.discord.media');
  await page.keyboard.press('Escape');
  const au = await page.evaluate(() => {
    const m = window.__po.views.map;
    const q = m.project(134, -25);
    const r = m.canvas.getBoundingClientRect();
    return { x: r.left + q[0], y: r.top + q[1] };
  });
  await page.mouse.click(au.x, au.y);
  await page.locator('#countryView').waitFor();
  assert.match(await page.locator('#countryView').innerText(), /オーストラリア/);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+f');
  await page.locator('#search').fill('steam');
  await page.waitForTimeout(300);
  const vis = await page.evaluate(() => { const m = window.__po.views.map; return [...m.arcs.values()].filter(a => m.visible(a)).map(a => a.id).sort(); });
  assert.deepEqual(vis, ['steam.exe|23.62.226.17', 'steamwebhelper.exe|23.59.200.146']);
  assert.deepEqual(errors, []);
  await page.close();
});

test('地図はホイールで 8 倍まで拡大できる', async () => {
  const { page } = await open('static');
  await page.keyboard.press('2');
  await page.mouse.move(640, 400);
  for (let i = 0; i < 20; i++) await page.mouse.wheel(0, -400);
  assert.equal(await page.evaluate(() => window.__po.views.map.k), 8);
  await page.close();
});

test('流れの図は各列の合計が一致し、箱を押すとアプリの詳細・カードが開き、帯に乗せると量が出る', async () => {
  const { page, errors } = await open('static');
  await page.keyboard.press('3');
  await page.waitForTimeout(300);
  const sums = await page.evaluate(() => {
    const ns = [...window.__po.views.flow.nodes.values()].map(r => r.data);
    const s = k => Math.round(ns.filter(n => n.kind === k || (k === 'peer' && n.kind === 'other')).reduce((a, n) => a + n.value, 0));
    return [s('app'), s('country'), s('peer')];
  });
  assert.ok(sums[0] > 0 && sums[0] === sums[1] && sums[1] === sums[2], JSON.stringify(sums));
  await page.locator('[data-node="a:steam"] rect').click();
  await page.locator('#appDetail').waitFor();
  assert.match(await page.locator('#appDetail').innerText(), /Steam/);
  await page.locator('[data-node="p:steam.exe|23.62.226.17"] rect').click();
  await page.locator('#card.open').waitFor();
  assert.equal(await page.locator('#card .c-title').innerText(), 'cache4-tyo1.steamcontent.com');
  await page.keyboard.press('Escape');
  await page.locator('label:has(input[name=flowDir][value=up])').click();
  await page.waitForTimeout(100);
  const up = await page.evaluate(() => [...window.__po.views.flow.nodes.values()].filter(r => r.data.kind === 'app').reduce((a, r) => a + r.data.value, 0));
  assert.ok(up < sums[0]);
  const box = await page.locator('path.f-link').first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.move(box.x + box.width / 2 + 1, box.y + box.height / 2);
  await page.waitForTimeout(100);
  assert.deepEqual(errors, []);
  await page.close();
});

const addFlow = page => page.evaluate(() => {
  const s = window.__po.source;
  const f = { ...s.flows[0], id: 'chrome.exe|8.8.4.4', ip: '8.8.4.4', host: 'dns.google', lat: 37.4, lon: -122.1, country: 'アメリカ合衆国' };
  s.flows = [...s.flows, f];
  s.emitSnapshot();
});

test('新しい相手が現れると弧が伸びて着いた先に波紋が出て、動きを減らす設定では出ない', async () => {
  const { page } = await open('static');
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => [...window.__po.globe.arcs.values()].every(a => a.born === -Infinity)), true);
  await addFlow(page);
  assert.ok(await page.evaluate(() => window.__po.globe.arcs.get('chrome.exe|8.8.4.4').born > 0));
  await page.waitForFunction(() => window.__po.globe.ripples.some(r => r.id === 'chrome.exe|8.8.4.4'));
  await page.close();
  const { page: still } = await open('static', { reducedMotion: 'reduce' });
  await still.waitForTimeout(500);
  await addFlow(still);
  await still.waitForTimeout(1200);
  assert.equal(await still.evaluate(() => window.__po.globe.arcs.get('chrome.exe|8.8.4.4').born), -Infinity);
  assert.equal(await still.evaluate(() => window.__po.globe.ripples.length), 0);
  await still.close();
});

test('合計の通信量で大気の光の強さが変わり、夜側は太陽の位置で決まる', async () => {
  const { page } = await open('static');
  const [hi, lo] = await page.evaluate(() => {
    const g = window.__po.globe;
    const flows = [...g.arcs.values()].map(a => a.flow);
    g.update(flows); const a = g.pulseTarget;
    g.update(flows.map(f => ({ ...f, down: 10, up: 0 }))); const b = g.pulseTarget;
    return [a, b];
  });
  assert.ok(hi > lo + 0.3, `${hi} ${lo}`);
  const sun = await page.evaluate(() => { const g = window.__po.globe; g.setSunTime(new Date('2026-06-21T03:00:00Z')); return [g.sun, window.__po.views.map.sun]; });
  assert.ok(Math.abs(sun[0].lon - 135.4) < 1.5);
  assert.ok(sun[1]);
  await page.close();
});

test('シネマモードは C で始まり上位の相手から順に巡り、操作すると止まる', async () => {
  const { page } = await open('static');
  await page.keyboard.press('2');
  await page.keyboard.press('c');
  assert.equal(await page.locator('#stage').isVisible(), true);
  await page.locator('#cine').waitFor();
  assert.match(await page.locator('#cine').innerText(), /cache4-tyo1\.steamcontent\.com|singapore1234/);
  assert.equal(await page.locator('#cineBtn').getAttribute('aria-pressed'), 'true');
  assert.ok(await page.evaluate(() => !!window.__po.globe.fly));
  await page.evaluate(() => { const c = window.__po.cinema; clearTimeout(c.timer); c.ms = 300; c.timer = setTimeout(() => {}, 0); });
  await page.evaluate(() => new Promise(r => setTimeout(r, 0)));
  const second = await page.evaluate(() => { const c = window.__po.cinema; return c.order[1]; });
  assert.ok(second);
  await page.mouse.move(640, 400);
  await page.mouse.down();
  await page.mouse.up();
  await page.locator('#cine').waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => window.__po.cinema.on), false);
  await page.close();
});

test('タイムラインを押すとその時刻の通信が出て、再生・速さ・いまに戻るが効き、記録中の印が出る', async () => {
  const { page, errors } = await open('static');
  await page.locator('#timeline').waitFor();
  assert.equal(await page.locator('#recTag').isVisible(), true);
  await page.waitForFunction(() => window.__po.tl.bins.length > 0);
  const box = await page.locator('#tlTrack').boundingBox();
  const t = await page.evaluate(() => Date.now() - 55 * 60000);
  const x = await page.evaluate(t => { const { tl } = window.__po; return (t - tl.from) / (tl.to - tl.from); }, t);
  await page.mouse.click(box.x + box.width * x, box.y + box.height / 2);
  await page.locator('#replayTag').waitFor();
  await page.locator('#tlNow').waitFor();
  await page.waitForFunction(() => window.__po.state.flows.find(f => f.app === 'steam')?.down > 5e6);
  const legend = await page.locator('#appList button[data-app=steam] .rt').innerText();
  assert.match(legend, /MB\/s/);
  assert.ok(await page.evaluate(() => window.__po.source.sent.some(m => m.type === 'history' && m.action === 'at')));
  await page.evaluate(() => window.__po.globe.select('steam.exe|23.62.226.17'));
  await page.locator('#card.open').waitFor();
  await page.waitForFunction(() => (window.__po.replay.series.get('steam.exe|23.62.226.17') ?? []).length >= 50);
  assert.match(await page.locator('#card').innerText(), /までの 10 分/);
  assert.equal(await page.locator('#card .c-totals').isVisible(), false);
  await page.keyboard.press('Escape');
  await page.locator('label:has(input[name=speed][value="600"])').click();
  const t0 = await page.evaluate(() => window.__po.replay.t);
  await page.locator('#tlPlay').click();
  await page.waitForTimeout(800);
  const t1 = await page.evaluate(() => window.__po.replay.t);
  assert.ok(t1 - t0 >= 300000, `${t1 - t0}`);
  await page.locator('#tlNow').click();
  await page.locator('#replayTag').waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => window.__po.replay.on), false);
  assert.ok(await page.evaluate(() => window.__po.state.flows.find(f => f.app === 'steam').down < 5e6));
  for (const [key, check] of [['2', 'map'], ['3', 'flow']]) {
    await page.keyboard.press(key);
    await page.mouse.click(box.x + box.width * x, box.y + box.height / 2);
    await page.waitForFunction(k => {
      const v = window.__po.views[k];
      const f = k === 'map' ? v.arcs.get('steam.exe|23.62.226.17')?.flow : v.flows.find(z => z.id === 'steam.exe|23.62.226.17');
      return window.__po.replay.on && f?.down > 5e6;
    }, check);
    await page.locator('#tlNow').click();
  }
  assert.deepEqual(errors, []);
  await page.close();
});

test('記録の書き出しで期間と形式が送られ、選んだ範囲も使え、読み込むとファイル名が出て閉じると戻る', async () => {
  const { page } = await open('static');
  await page.locator('#timeline').waitFor();
  await page.waitForFunction(() => window.__po.tl.bins.length > 0);
  await page.locator('#tlMenu').click();
  await page.locator('#histDlg[open]').waitFor();
  assert.equal(await page.locator('#histRangeSel').isDisabled(), true);
  await page.locator('label:has(input[name=histRange][value=all])').click();
  await page.locator('label:has(input[name=histFormat][value=csv])').click();
  await page.locator('#histExport').click();
  const ex = await page.evaluate(() => window.__po.source.sent.find(m => m.type === 'history' && m.action === 'export'));
  const h = await page.evaluate(() => window.__po.state.history);
  assert.equal(ex.format, 'csv');
  assert.equal(ex.from, h.first);
  await page.waitForFunction(() => /packet-orbit-history-.*\.csv/.test(document.querySelector('#notice')?.textContent ?? ''));
  const box = await page.locator('#tlTrack').boundingBox();
  await page.keyboard.down('Shift');
  await page.mouse.move(box.x + box.width * 0.2, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.4, box.y + 10, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  assert.ok(await page.evaluate(() => !!window.__po.tl.sel));
  await page.locator('#tlMenu').click();
  await page.locator('label:has(input[name=histRange][value=sel])').click();
  await page.locator('label:has(input[name=histFormat][value=json])').click();
  await page.locator('#histExport').click();
  const sel = await page.evaluate(() => { const s = window.__po.source.sent.filter(m => m.type === 'history' && m.action === 'export').at(-1); return [s.format, s.to - s.from, window.__po.tl.sel]; });
  assert.equal(sel[0], 'json');
  assert.ok(Math.abs(sel[1] - (sel[2][1] - sel[2][0])) <= 2);
  await page.locator('#tlMenu').click();
  await page.locator('#histImport').click();
  await page.locator('#fileTag').waitFor();
  assert.match(await page.locator('#fileTag').innerText(), /packet-orbit-history-demo\.json/);
  await page.locator('#replayTag').waitFor();
  assert.equal(await page.locator('#recTag').isVisible(), false);
  await page.locator('#fileClose').click();
  await page.locator('#fileTag').waitFor({ state: 'hidden' });
  await page.locator('#replayTag').waitFor({ state: 'hidden' });
  await page.close();
});

test('設定で記録の期間を選ぶと setHistory が送られ、すべて消すは 2 回押すと消える', async () => {
  const { page } = await open('static');
  await page.locator('#settingsBtn').click();
  await page.locator('#settings[open]').waitFor();
  assert.equal(await page.locator('input[name=histDays][value="7"]').isChecked(), true);
  assert.match(await page.locator('#histSize').innerText(), /保存している記録：\d/);
  await page.locator('label:has(input[name=histDays][value="1"])').click();
  assert.ok(await page.evaluate(() => window.__po.source.sent.some(m => m.type === 'setHistory' && m.days === 1)));
  await page.locator('label:has(input[name=histDays][value="0"])').click();
  await page.locator('#recTag').waitFor({ state: 'hidden' });
  await page.locator('#histClear').click();
  assert.equal(await page.evaluate(() => window.__po.source.sent.some(m => m.action === 'clear')), false);
  await page.locator('#histClear').click();
  assert.equal(await page.evaluate(() => window.__po.source.sent.some(m => m.action === 'clear')), true);
  await page.locator('#timeline').waitFor({ state: 'hidden' });
  await page.close();
});

async function shade(page, points) {
  return page.evaluate(async points => {
    const g = window.__po.globe;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const cv = g.renderer.domElement;
    const c2 = document.createElement('canvas'); c2.width = cv.width; c2.height = cv.height;
    const ctx = c2.getContext('2d'); ctx.drawImage(cv, 0, 0);
    const V = g.tmp.constructor, D = Math.PI / 180;
    return points.map(([lat, lon]) => {
      const phi = (90 - lat) * D, th = (lon + 180) * D;
      const p = new V(-Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th)).project(g.camera);
      const x = Math.round((p.x + 1) / 2 * cv.width), y = Math.round((1 - p.y) / 2 * cv.height);
      const d = ctx.getImageData(x - 6, y - 6, 13, 13).data;
      let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2];
      return s / (d.length / 4) / 3;
    });
  }, points);
}

test('写実の地球は、太陽の当たる側が夜の側より明るく、既定では外部に接続しない', async () => {
  const { page, requests, errors } = await open('static');
  await page.evaluate(async () => {
    const g = window.__po.globe;
    await g.earthReady;
    g.setFilter(() => false);
    g.setClouds('off');
    g.setSunTime(new Date('2025-03-20T12:00:00Z'));
    g.fly = null; g.lookAt(0, 70);
  });
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => window.__po.globe.earthMode), 'real');
  const [day, night] = await shade(page, [[15, 30], [-20, 110]]);
  assert.ok(day > 170, `昼側（サハラの東）：${day}`);
  const sea = (await shade(page, [[-5, 45]]))[0];
  assert.ok(sea > 55, `昼側の海：${sea}`);
  assert.ok(day > night * 3, `昼側 ${day}・夜側 ${night}`);
  assert.deepEqual(requests.filter(u => !u.startsWith(base)), []);
  assert.deepEqual(errors, []);
  await page.close();
});

test('地球の見た目はイラストと写実を切り替えられ、雲は写実のときだけ出る', async () => {
  const { page, errors } = await open('static');
  const r = await page.evaluate(async () => {
    const g = window.__po.globe;
    await g.earthReady;
    await g.cloudsReady;
    const real = { mat: g.earth.material === g.realMat, clouds: g.clouds.visible };
    g.setEarth('art');
    await g.earthReady;
    const art = { mat: g.earth.material === g.earthMat, clouds: g.clouds.visible };
    g.setEarth('real');
    await g.earthReady;
    g.setClouds('off');
    await g.cloudsReady;
    const off = g.clouds.visible;
    return { real, art, off };
  });
  assert.deepEqual(r, { real: { mat: true, clouds: true }, art: { mat: true, clouds: false }, off: false });
  assert.deepEqual(errors, []);
  await page.close();
});

test('設定で地球の見た目と雲を変えると、すぐ地球儀が変わり、アプリに伝わる', async () => {
  const { page, errors } = await open('static');
  await page.evaluate(() => window.__po.globe.cloudsReady);
  await page.locator('#settingsBtn').click();
  assert.equal(await page.locator('input[name=earth][value=real]').isChecked(), true);
  assert.equal(await page.locator('input[name=clouds][value=bundled]').isChecked(), true);
  await page.locator('input[name=earth][value=art]').check({ force: true });
  await page.waitForFunction(() => window.__po.globe.earth.material === window.__po.globe.earthMat);
  assert.equal(await page.locator('input[name=clouds][value=off]').isDisabled(), true);
  await page.locator('input[name=earth][value=real]').check({ force: true });
  await page.waitForFunction(() => window.__po.globe.earth.material === window.__po.globe.realMat);
  await page.locator('input[name=clouds][value=off]').check({ force: true });
  await page.waitForFunction(() => !window.__po.globe.clouds.visible);
  const sent = await page.evaluate(() => window.__po.source.sent.filter(m => m.type === 'setEarth' || m.type === 'setClouds'));
  assert.deepEqual(sent, [{ type: 'setEarth', earth: 'art' }, { type: 'setEarth', earth: 'real' }, { type: 'setClouds', clouds: 'off' }]);
  await page.evaluate(() => { const s = window.__po.source; s.earth = 'art'; s.clouds = 'live'; s.emitState(); });
  assert.equal(await page.locator('input[name=earth][value=art]').isChecked(), true);
  assert.equal(await page.locator('input[name=clouds][value=live]').isChecked(), true);
  assert.deepEqual(errors, []);
  await page.close();
});

test('昨日の実際の雲の画像が届くと、その雲を流さずに載せ、届かないうちは同梱の雲を出す', async () => {
  const { page, errors } = await open('static');
  const r = await page.evaluate(async () => {
    const g = window.__po.globe, s = window.__po.source;
    await g.cloudsReady;
    s.clouds = 'live'; s.emitState();
    await g.cloudsReady;
    const before = { drift: g.cloudDrift, visible: g.clouds.visible };
    const c = document.createElement('canvas'); c.width = 64; c.height = 32;
    const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 64, 32); x.fillStyle = '#fff'; x.fillRect(10, 10, 20, 8);
    const src = c.toDataURL('image/jpeg');
    s.emit({ type: 'clouds', src, date: '2026-12-03' });
    await g.cloudsReady;
    const after = { drift: g.cloudDrift, visible: g.clouds.visible, loaded: g.cloudLoaded === src };
    s.clouds = 'bundled'; s.emitState();
    await g.cloudsReady;
    return { before, after, back: g.cloudDrift };
  });
  assert.deepEqual(r, { before: { drift: true, visible: true }, after: { drift: false, visible: true, loaded: true }, back: true });
  assert.deepEqual(errors, []);
  await page.close();
});

test('雲の取得の説明が状態に載っていれば設定に出す', async () => {
  const { page } = await open('static');
  await page.evaluate(() => { const s = window.__po.source; s.cloudNote = '昨日の雲を取得できなかったため、同梱の雲を使っています（サーバーの応答 503）。'; s.emitState(); });
  await page.locator('#settingsBtn').click();
  assert.equal(await page.locator('#cloudNote').textContent(), '昨日の雲を取得できなかったため、同梱の雲を使っています（サーバーの応答 503）。');
  await page.close();
});

test('写実でダークのときは背景が星空になり、地図や流れの図の表示ではいつもの背景に戻る', async () => {
  const { page } = await open('static', { colorScheme: 'dark' });
  await page.evaluate(() => window.__po.globe.earthReady);
  assert.equal(await page.locator('#stage').getAttribute('data-space'), 'on');
  assert.equal(await page.evaluate(() => window.__po.globe.space.visible), true);
  await page.keyboard.press('2');
  await page.waitForFunction(() => document.getElementById('stage').dataset.space === 'off');
  await page.keyboard.press('1');
  await page.waitForFunction(() => document.getElementById('stage').dataset.space === 'on');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForFunction(() => document.getElementById('stage').dataset.space === 'off');
  await page.close();
});

test('雲を素早く切り替えても、最後に選んだ雲が出る', async () => {
  const { page, errors } = await open('static');
  const r = await page.evaluate(async () => {
    const g = window.__po.globe;
    await g.cloudsReady;
    const c = document.createElement('canvas'); c.width = 64; c.height = 32;
    const src = c.toDataURL('image/jpeg');
    const load = g.loadImage;
    g.loadImage = s => s === src ? new Promise(r => setTimeout(r, 600)).then(() => load(s)) : load(s);
    g.setClouds('live', src);
    await new Promise(r => setTimeout(r, 100));
    g.setClouds('bundled');
    await g.cloudsReady;
    await new Promise(r => setTimeout(r, 1500));
    return { bundled: g.cloudLoaded === g.assetBase + 'clouds.jpg', drift: g.cloudDrift };
  });
  assert.deepEqual(r, { bundled: true, drift: true });
  assert.deepEqual(errors, []);
  await page.close();
});

test('イラストの間にテーマを変えても、写実に戻すと新しいテーマで描く', async () => {
  const { page } = await open('static', { colorScheme: 'dark' });
  const r = await page.evaluate(async () => {
    const g = window.__po.globe;
    await g.earthReady;
    g.setEarth('art'); await g.earthReady;
    g.setTheme('light'); await g.ready;
    g.setEarth('real'); await g.earthReady;
    return g.realMat.uniforms.ambient.value;
  });
  assert.equal(r, 0.1);
  await page.close();
});

const JA_CHARS = '[\u3040-\u30ff\u3400-\u9fff\uff01-\uff60]';

async function japaneseOn(page) {
  return page.evaluate(src => {
    const re = new RegExp(src);
    const bad = [];
    const ja = e => { const j = e.closest('[lang=ja]'); return j && j !== document.documentElement; };
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const n = walk.currentNode;
      const el = n.parentElement;
      if (!el || ja(el) || el.closest('script,style') || !el.checkVisibility()) continue;
      if (re.test(n.textContent)) bad.push(n.textContent.trim().slice(0, 80));
    }
    for (const el of document.querySelectorAll('[title],[aria-label],[placeholder]')) {
      if (ja(el)) continue;
      for (const a of ['title', 'aria-label', 'placeholder']) {
        const v = el.getAttribute(a);
        if (v && re.test(v)) bad.push(`${el.id || el.tagName} ${a}: ${v}`);
      }
    }
    return [...new Set(bad)];
  }, JA_CHARS);
}

test('英語では、どのパネルを開いても日本語の文字が出ない', async () => {
  const { page, errors } = await open('static&lang=en');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
  const check = async where => assert.deepEqual(await japaneseOn(page), [], where);
  await check('main');
  await page.locator('#settingsBtn').click();
  await page.locator('#settings[open]').waitFor();
  await check('settings');
  await page.keyboard.press('Escape');
  await page.locator('#timeline').waitFor();
  await page.waitForFunction(() => window.__po.tl.bins.length > 0);
  await page.locator('#tlMenu').click();
  await page.locator('#histDlg[open]').waitFor();
  await check('history');
  await page.keyboard.press('Escape');
  await page.locator('#rankBtn').click();
  await page.locator('#rankView').waitFor();
  await check('rank peer');
  await page.locator('#rankView label:has(input[value=country])').click();
  assert.match(await page.locator('#rankView .rank-row').first().innerText(), /Japan/);
  await page.locator('#rankView label:has(input[value=period])').click();
  await check('rank country period');
  await page.locator('#rankBtn').click();
  await page.locator('#appList button[data-app=chrome]').click();
  await page.locator('#appDetail').waitFor();
  await check('app detail');
  await page.locator('#appDetail [data-id="chrome.exe|104.18.32.47"]').click();
  await page.locator('#card.open').waitFor();
  await page.waitForTimeout(300);
  await check('card');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__po.globe.listeners.country.forEach(fn => fn({ lat: 36, lon: 138 })));
  await page.locator('#countryView').waitFor();
  assert.match(await page.locator('#countryView').innerText(), /Japan/);
  await check('country');
  await page.keyboard.press('Escape');
  await page.locator('#exportBtn').click();
  await check('export menu');
  await page.keyboard.press('Escape');
  await page.keyboard.press('3');
  await page.waitForTimeout(300);
  await check('flow');
  await page.keyboard.press('2');
  await page.waitForTimeout(300);
  await check('map');
  assert.deepEqual(errors, []);
  await page.close();
});

test('英語の初回の都市選びと位置データの確認に日本語が出ず、英語の名前で探せる', async () => {
  const { page } = await open('first-run&lang=en');
  await page.locator('#originDlg[open]').waitFor();
  assert.deepEqual(await japaneseOn(page), []);
  await page.locator('#citySearch').fill('osaka');
  await page.locator('#cityList button[data-id=osaka]').click();
  await page.locator('#geoDlg[open]').waitFor();
  assert.deepEqual(await japaneseOn(page), []);
  await page.locator('#geoNo').click();
  assert.equal(await page.locator('#originName').innerText(), 'Osaka');
  await page.close();
});

test('言語の設定は自動なら表示言語に合わせ、切り替えるとすぐ変わって setLanguage が送られる', async () => {
  const { page } = await open('static', { locale: 'en-US' });
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
  await page.close();
  const ja = await open('static');
  const p = ja.page;
  assert.equal(await p.evaluate(() => document.documentElement.lang), 'ja');
  await p.locator('#settingsBtn').click();
  await p.locator('#settings[open]').waitFor();
  assert.equal(await p.locator('input[name=language][value=auto]').isChecked(), true);
  const before = await japaneseOn(p);
  assert.ok(before.length > 5, JSON.stringify(before));
  await p.locator('label:has(input[name=language][value=en])').click();
  await p.waitForFunction(() => document.documentElement.lang === 'en');
  assert.ok(await p.evaluate(() => window.__po.source.sent.some(m => m.type === 'setLanguage' && m.language === 'en')));
  assert.deepEqual(await japaneseOn(p), []);
  assert.match(await p.locator('#settings').innerText(), /Language/);
  await p.keyboard.press('Escape');
  await p.locator('#rankBtn').click();
  await p.locator('#rankView label:has(input[value=country])').click();
  assert.match(await p.locator('#rankView .rank-row').first().innerText(), /Japan/);
  await p.locator('#settingsBtn').click();
  await p.locator('label:has(input[name=language][value=ja])').click();
  await p.waitForFunction(() => document.documentElement.lang === 'ja');
  assert.match(await p.locator('#settings').innerText(), /言語/);
  await p.close();
});

test('新しい版があれば上の帯の下に出て、押すと Release のページを開き、×でその版を知らせなくなる', async () => {
  const { page } = await open('static&update=available');
  await page.locator('#updateTag').waitFor();
  assert.match(await page.locator('#updateTag').innerText(), /v9\.9\.9 があります/);
  await page.locator('#updateOpen').click();
  const opened = await page.evaluate(() => window.__po.source.sent.filter(m => m.type === 'openUrl').map(m => m.url));
  assert.equal(opened.length, 1);
  assert.match(opened[0], /^https:\/\/github\.com\/kotaooka\/packet-orbit\/releases\//);
  await page.locator('#updateDismiss').click();
  await page.locator('#updateTag').waitFor({ state: 'hidden' });
  assert.ok(await page.evaluate(() => window.__po.source.sent.some(m => m.type === 'skipUpdate' && m.version === '9.9.9')));
  await page.close();
});

test('設定の「今すぐ確かめる」は確かめている間は押せず、結果を出し、自動の確認を切り替えられる', async () => {
  const { page } = await open('static');
  assert.equal(await page.locator('#updateTag').isVisible(), false);
  await page.locator('#settingsBtn').click();
  await page.locator('#settings[open]').waitFor();
  assert.equal(await page.locator('input[name=checkUpdates][value=on]').isChecked(), true);
  await page.locator('#updateCheck').click();
  assert.match(await page.locator('#updateStatus').innerText(), /確かめています/);
  assert.equal(await page.locator('#updateCheck').isDisabled(), true);
  await page.waitForFunction(() => /最新の版です/.test(document.querySelector('#updateStatus').textContent));
  assert.equal(await page.locator('#updateCheck').isDisabled(), false);
  await page.locator('label:has(input[name=checkUpdates][value=off])').click();
  assert.ok(await page.evaluate(() => window.__po.source.sent.some(m => m.type === 'setCheckUpdates' && m.on === false)));
  await page.close();
  const err = await open('static&update=error&lang=en');
  await err.page.locator('#settingsBtn').click();
  await err.page.locator('#updateCheck').click();
  await err.page.waitForFunction(() => /Could not check/.test(document.querySelector('#updateStatus').textContent));
  assert.equal(await err.page.locator('#updateTag').isVisible(), false);
  await err.page.close();
});

test('英語でも 960×600 で上の帯のボタンが重ならず、新しい版の知らせも窓に収まる', async () => {
  const { page } = await open('static&lang=en&update=available', { viewport: { width: 960, height: 600 } });
  await page.locator('#updateTag').waitFor();
  const boxes = await page.evaluate(() => [...document.querySelectorAll('.bar > *, .bar-end > *')].filter(e => e.offsetParent && !e.classList.contains('bar-end')).map(e => { const r = e.getBoundingClientRect(); return { id: e.id || e.className, l: r.left, r: r.right, t: r.top, b: r.bottom }; }));
  for (const b of boxes) assert.ok(b.l >= 0 && b.r <= 960, JSON.stringify(b));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    assert.ok(a.r <= b.l + 0.5 || b.r <= a.l + 0.5 || a.b <= b.t || b.b <= a.t, `${JSON.stringify(a)} ${JSON.stringify(b)}`);
  }
  const tag = await page.locator('#updateTag').boundingBox();
  assert.ok(tag.x >= 0 && tag.x + tag.width <= 960, JSON.stringify(tag));
  await page.evaluate(() => window.__po.globe.select('steam.exe|23.62.226.17'));
  await page.locator('#card.open').waitFor();
  await page.waitForTimeout(400);
  const [l, c] = await Promise.all([page.locator('#legend').boundingBox(), page.locator('#card').boundingBox()]);
  assert.ok(c.x + c.width <= l.x || c.y >= l.y + l.height, `legend ${JSON.stringify(l)} card ${JSON.stringify(c)}`);
  assert.ok(l.y + l.height <= 600 && c.y + c.height <= 600);
  await page.close();
});
