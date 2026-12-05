import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { DICT, t, setLang, countryOf, appNameOf, localizeFlow, cityName, cityPlace, guessLang, fmtStamp } from '../../web/src/i18n.js';

const JA = /[぀-ヿ㐀-鿿！-｠]/;
const VARS = { count: 2, name: 'Chrome', from: 'a', to: 'b', days: 7, date: '2026-12-01', pct: 50, msg: 'x', num: 1, unit: 'MB', version: '1.3.1', reason: 'r', label: 'IP', time: 't', path: 'p', list: '443', more: '', s: 1, m: 2, h: 3 };

afterEach(() => setLang('ja', null));

test('どの項目も日本語と英語の両方があり、英語に日本語の文字が無い', () => {
  for (const [key, pair] of Object.entries(DICT)) {
    assert.equal(pair.length, 2, key);
    setLang('ja', null);
    assert.ok(t(key, VARS).length > 0 || key === 'sentence.sep', key);
    setLang('en', null);
    const en = t(key, VARS);
    assert.ok(en.length > 0 || ['sentence.sep', 'app.count'].includes(key), key);
    assert.ok(!JA.test(en), `${key}: ${en}`);
  }
});

test('引数を埋め、英語は数で単数と複数を分ける', () => {
  assert.equal(t('conns', { count: 3 }), '3 件');
  setLang('en', null);
  assert.equal(t('conns', { count: 1 }), '1 connection');
  assert.equal(t('conns', { count: 3 }), '3 connections');
  assert.equal(t('update.available', { version: '1.3.1' }), 'v1.3.1 is available');
  assert.equal(t('card.ports', { list: '443, 80', more: '' }), 'port 443, 80');
});

test('英語では国のコードから国の名前を作り、日本語では位置データの名前のまま', () => {
  const us = { kind: 'public', country: 'アメリカ合衆国', cc: 'US' };
  assert.equal(countryOf(us), 'アメリカ合衆国');
  setLang('en', null);
  assert.equal(countryOf(us), 'United States');
  assert.equal(countryOf({ kind: 'private', country: '家庭内ネットワーク' }), 'Local network');
  assert.equal(countryOf({ kind: 'unknown', country: '場所不明', cc: null }), 'Unknown location');
});

test('読みやすく置き換えたアプリの名前は言語に合わせ、ほかは元の名前', () => {
  setLang('en', null);
  assert.equal(appNameOf({ app: 'svchost', appName: 'Windows のサービス' }), 'Windows services');
  assert.equal(appNameOf({ app: 'chrome', appName: 'Chrome' }), 'Chrome');
});

test('訳した通信は元の名前を持ち、言語を変えて訳し直せる', () => {
  setLang('en', null);
  const f = localizeFlow({ app: 'svchost', appName: 'Windows のサービス', kind: 'public', country: '日本', cc: 'JP' });
  assert.equal(f.country, 'Japan');
  setLang('ja', null);
  const back = localizeFlow(f);
  assert.equal(back.country, '日本');
  assert.equal(back.appName, 'Windows のサービス');
});

test('都市の名前と場所は言語に合わせる', () => {
  const c = { name: '札幌', nameEn: 'Sapporo', region: '北海道', regionEn: 'Hokkaido', country: '日本', countryEn: 'Japan' };
  assert.equal(`${cityName(c)} ${cityPlace(c)}`, '札幌 北海道');
  setLang('en', null);
  assert.equal(`${cityName(c)} ${cityPlace(c)}`, 'Sapporo Hokkaido');
  assert.equal(cityPlace({ name: 'ロンドン', nameEn: 'London', country: 'イギリス', countryEn: 'United Kingdom', region: null, regionEn: null }), 'United Kingdom');
});

test('Windows の表示言語が日本語なら日本語、それ以外は英語', () => {
  assert.equal(guessLang({ language: 'ja-JP' }), 'ja');
  assert.equal(guessLang({ language: 'ja' }), 'ja');
  assert.equal(guessLang({ language: 'en-US' }), 'en');
  assert.equal(guessLang({ language: 'jv-ID' }), 'en');
  assert.equal(guessLang({}), 'en');
});

test('日時は言語に合わせて書く', () => {
  const ms = new Date(2026, 11, 5, 13, 37, 20).getTime();
  assert.equal(fmtStamp(ms), '12/5 13:37:20');
  setLang('en', null);
  assert.equal(fmtStamp(ms), 'Dec 5, 1:37:20 PM');
  assert.equal(fmtStamp(ms, false), 'Dec 5, 1:37 PM');
});
