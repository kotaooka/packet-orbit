import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchesQuery, ranking, appDetail, SeriesBuffer, sparkPath, fmtBytes, fmtDuration, orgLabel, cardTitle } from '../../web/src/model.js';

const F = (o = {}) => ({
  id: `${o.exe ?? 'chrome.exe'}|${o.ip ?? '1.1.1.1'}`, app: 'chrome', appName: 'Chrome', exe: 'chrome.exe', ip: '1.1.1.1', host: 'one.one.one.one',
  kind: 'public', country: 'オーストラリア', cc: 'AU', city: 'Sydney', region: 'New South Wales', lat: -33.8, lon: 151.2,
  asn: 13335, asOrg: 'Cloudflare, Inc.', down: 100, up: 10, totalDown: 1000, totalUp: 100, ports: [443], protos: ['UDP'], idle: 0, ...o,
});

test('検索はアプリ名・実行ファイル・ホスト名・IP・国・都市・運営元のどれかに含まれれば当たる', () => {
  const f = F();
  for (const q of ['chrome', 'CHROME.EXE', 'one.one', '1.1.1', 'オーストラリア', 'sydney', 'cloudflare', 'AS13335', 'as13335', 'ｃｈｒｏｍｅ']) assert.ok(matchesQuery(f, q), q);
  for (const q of ['discord', '8.8.8.8', '日本']) assert.ok(!matchesQuery(f, q), q);
  assert.ok(matchesQuery(f, ''));
  assert.ok(matchesQuery(f, '   '));
});

test('検索は空白で区切ると全部の語に当たるものだけ', () => {
  const f = F();
  assert.ok(matchesQuery(f, 'chrome sydney'));
  assert.ok(!matchesQuery(f, 'chrome tokyo'));
});

test('ランキングは相手・国・アプリごとにいまの量と通算の量の順で上位を返す', () => {
  const flows = [
    F({ ip: '1.1.1.1', down: 100, up: 0, totalDown: 50, totalUp: 0 }),
    F({ ip: '2.2.2.2', host: null, country: '日本', cc: 'JP', down: 300, up: 0, totalDown: 10, totalUp: 0 }),
    F({ ip: '3.3.3.3', app: 'steam', appName: 'Steam', exe: 'steam.exe', country: '日本', cc: 'JP', down: 50, up: 0, totalDown: 900, totalUp: 0 }),
  ];
  assert.deepEqual(ranking(flows, 'peer', 'now').map(r => r.label), ['2.2.2.2', 'one.one.one.one', 'one.one.one.one']);
  assert.deepEqual(ranking(flows, 'peer', 'total').map(r => r.value), [900, 50, 10]);
  assert.deepEqual(ranking(flows, 'country', 'now').map(r => [r.label, r.value]), [['日本', 350], ['オーストラリア', 100]]);
  assert.deepEqual(ranking(flows, 'app', 'total').map(r => [r.label, r.value]), [['Steam', 900], ['Chrome', 60]]);
  assert.equal(ranking(Array.from({ length: 30 }, (_, i) => F({ ip: `9.9.9.${i}` })), 'peer', 'now').length, 10);
});

test('ランキングの国は同じネットワークと場所不明を入れない', () => {
  const flows = [F({ kind: 'private', country: '同じネットワーク', cc: null }), F({ kind: 'unknown', country: '場所不明', cc: null }), F()];
  assert.deepEqual(ranking(flows, 'country', 'now').map(r => r.label), ['オーストラリア']);
});

test('アプリの詳細は相手を量の順に並べ国ごとの量と合計を持つ', () => {
  const flows = [
    F({ ip: '1.1.1.1', down: 100, up: 0 }),
    F({ ip: '2.2.2.2', country: '日本', cc: 'JP', down: 300, up: 20 }),
    F({ ip: '3.3.3.3', country: '日本', cc: 'JP', down: 10, up: 0 }),
    F({ app: 'steam', appName: 'Steam', ip: '4.4.4.4', down: 999 }),
  ];
  const d = appDetail(flows, 'chrome');
  assert.equal(d.name, 'Chrome');
  assert.equal(d.count, 3);
  assert.equal(d.rate, 430);
  assert.deepEqual(d.peers.map(p => p.ip), ['2.2.2.2', '1.1.1.1', '3.3.3.3']);
  assert.deepEqual(d.countries, [{ country: '日本', rate: 330 }, { country: 'オーストラリア', rate: 100 }]);
});

test('折れ線の記録は相手ごとに直近60点を持ち、いない秒は0で埋める', () => {
  const s = new SeriesBuffer(60);
  for (let i = 0; i < 70; i++) s.push(i * 1000, i === 65 ? [] : [F({ down: i, up: 1 })]);
  const pts = s.get('chrome.exe|1.1.1.1');
  assert.equal(pts.length, 60);
  assert.equal(pts.at(-1).down, 69);
  assert.equal(pts.at(-5).down, 0);
  assert.equal(pts[0].down, 10);
  assert.deepEqual(s.get('nope'), []);
});

test('折れ線の記録は60秒より長く出てこない相手を忘れる', () => {
  const s = new SeriesBuffer(60);
  s.push(0, [F()]);
  for (let i = 1; i <= 61; i++) s.push(i * 1000, []);
  assert.deepEqual(s.get('chrome.exe|1.1.1.1'), []);
});

test('折れ線のパスは幅と高さに収まり最大値が上端になる', () => {
  const d = sparkPath([{ down: 0 }, { down: 50 }, { down: 100 }], 'down', 100, 40, 100);
  assert.equal(d, 'M0,40 L50,20 L100,0');
  assert.equal(sparkPath([], 'down', 100, 40, 1), '');
  assert.equal(sparkPath([{ down: 5 }], 'down', 100, 40, 0), 'M0,40 L100,40');
});

test('バイト数と時間を読みやすく書く', () => {
  assert.deepEqual(fmtBytes(999), ['999', 'B']);
  assert.deepEqual(fmtBytes(1536), ['1.5', 'KB']);
  assert.deepEqual(fmtBytes(123456789), ['123', 'MB']);
  assert.deepEqual(fmtBytes(5.2e9), ['5.20', 'GB']);
  assert.equal(fmtDuration(42_000), '42 秒');
  assert.equal(fmtDuration(125_000), '2 分 5 秒');
  assert.equal(fmtDuration(2 * 3600_000 + 5 * 60_000), '2 時間 5 分');
  assert.equal(fmtDuration(-5), '0 秒');
});

test('運営元は番号と名前で書き、無ければ空', () => {
  assert.equal(orgLabel(F()), 'AS13335 Cloudflare, Inc.');
  assert.equal(orgLabel(F({ asn: null, asOrg: null })), '');
});

test('カードの見出しはホスト名、無ければIPアドレスで、下に国と都市', () => {
  assert.deepEqual(cardTitle(F()), { title: 'one.one.one.one', place: 'オーストラリア', sub: 'Sydney・New South Wales' });
  assert.deepEqual(cardTitle(F({ host: null })), { title: '1.1.1.1', place: 'オーストラリア', sub: 'Sydney・New South Wales' });
  assert.deepEqual(cardTitle(F({ host: null, kind: 'private', country: '同じネットワーク', city: null, region: null, ip: '192.168.1.2' })), { title: '192.168.1.2', place: '同じネットワーク', sub: '家庭や職場の機器' });
  assert.deepEqual(cardTitle(F({ city: 'Tokyo', region: 'Tokyo' })).sub, 'Tokyo');
});

test('国の輪郭から押した場所の国を見つけ、その国の相手だけを集める', async () => {
  const { readFile } = await import('node:fs/promises');
  const { countriesFrom, countryAt, flowsInCountry } = await import('../../web/src/countries.js');
  const topo = JSON.parse(await readFile(new URL('../../node_modules/world-atlas/countries-110m.json', import.meta.url), 'utf8'));
  const list = countriesFrom(topo);
  assert.equal(countryAt(list, 35.7, 139.7)?.properties.name, 'Japan');
  assert.equal(countryAt(list, 39.0, -98.0)?.properties.name, 'United States of America');
  assert.equal(countryAt(list, -82, 30)?.properties.name, 'Antarctica');
  assert.equal(countryAt(list, 0, -30), null);
  const jp = countryAt(list, 35.7, 139.7);
  const flows = [F({ ip: '1', lat: 35.68, lon: 139.69, country: '日本' }), F({ ip: '2' }), F({ ip: '3', lat: null, lon: null })];
  assert.deepEqual(flowsInCountry(jp, flows).map(f => f.ip), ['1']);
});
