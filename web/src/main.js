import { Globe } from './globe.js';
import { connect } from './bridge.js';
import { colorFor } from './palette.js';
import { fmtRate, distanceKm, escapeHtml as h, groupByApp, normalizeSearch } from './format.js';
import { startStars } from './stars.js';

const REPO = 'https://github.com/kotaooka/packet-orbit';
const $ = id => document.getElementById(id);
const version = document.documentElement.dataset.version || '0.0.0';
const mqDark = matchMedia('(prefers-color-scheme: dark)');
const mqMotion = matchMedia('(prefers-reduced-motion: reduce)');

const state = { theme: 'system', flows: [], origin: null, filter: null, selected: null, cities: [], geo: null, needsOrigin: false, version };
const { source, host } = connect(version);

function resolvedTheme() {
  return state.theme === 'system' ? (mqDark.matches ? 'dark' : 'light') : state.theme;
}

function num(b) {
  const [n, u] = fmtRate(b);
  return `<b class="num">${n}</b><span class="unit">${u}</span>`;
}

const globe = new Globe($('stage'), { theme: resolvedTheme(), reducedMotion: mqMotion.matches });
startStars(() => resolvedTheme(), () => mqMotion.matches);

function applyTheme() {
  const t = resolvedTheme();
  document.documentElement.dataset.theme = t;
  globe.setTheme(t);
  renderLegend();
  if (state.selected) renderCard();
}
mqDark.addEventListener('change', applyTheme);
mqMotion.addEventListener('change', () => globe.setReducedMotion(mqMotion.matches));

function renderTotals(t) {
  $('totDown').innerHTML = num(t.down);
  $('totUp').innerHTML = num(t.up);
  $('totCount').textContent = String(t.count);
}

function renderLegend() {
  const groups = groupByApp(state.flows);
  const max = groups[0]?.rate || 1;
  const theme = resolvedTheme();
  $('appList').innerHTML = groups.map(g => `
    <li><button type="button" class="app${state.filter === g.app ? ' on' : ''}${state.filter && state.filter !== g.app ? ' off' : ''}" data-app="${h(g.app)}" aria-pressed="${state.filter === g.app}" style="--c:${colorFor(g.app, theme)}">
      <span class="sw" aria-hidden="true"></span>
      <span class="nm">${h(g.name)}<small>${g.count} 件</small></span>
      <span class="rt">${num(g.rate)}</span>
      <span class="meter" aria-hidden="true"><i style="width:${Math.max(3, Math.sqrt(g.rate / max) * 100)}%"></i></span>
    </button></li>`).join('');
  const priv = state.flows.filter(f => f.kind === 'private').length;
  const unknown = state.flows.filter(f => f.kind === 'unknown').length;
  const notes = [];
  if (priv) notes.push(`同じネットワークの相手 ${priv} 件は、出発点のまわりの光の輪で表しています。`);
  if (unknown) notes.push(`場所が分からない相手が ${unknown} 件あります。`);
  if (state.geo && state.geo.status !== 'ready') notes.push('位置データが無いので、相手の場所は表示されません。設定から取り込めます。');
  notes.push('アプリを押すとその通信だけを表示します。線を押すと詳細を表示します。');
  $('legendNote').textContent = notes.join('');
  $('legend').hidden = groups.length === 0;
  if (state.filter && !groups.some(g => g.app === state.filter)) setFilter(null);
}

function setFilter(app) {
  state.filter = app;
  globe.setFilter(app);
  renderLegend();
}

$('appList').addEventListener('click', e => {
  const b = e.target.closest('button[data-app]');
  if (b) setFilter(state.filter === b.dataset.app ? null : b.dataset.app);
});

function placeLabel(f) {
  if (f.kind === 'private') return { main: '同じネットワーク', sub: '家庭や職場の機器' };
  const sub = [...new Set([f.city, f.region].filter(Boolean))].join('・');
  return { main: f.country || '場所不明', sub };
}

function renderCard() {
  const card = $('card');
  const f = state.flows.find(x => x.id === state.selected) || state.lastSelectedFlow;
  if (!f) return;
  const ended = !state.flows.some(x => x.id === state.selected);
  const place = placeLabel(f);
  const dist = f.lat != null && state.origin ? `${distanceKm(state.origin, f).toLocaleString('ja-JP')} km` : '—';
  card.style.setProperty('--c', colorFor(f.app, resolvedTheme()));
  card.innerHTML = `
    <div class="c-app"><span class="sw" aria-hidden="true"></span>${h(f.appName)}<small>${h(f.exe)}</small></div>
    <p class="c-place">${h(place.main)}${place.sub ? `<span>${h(place.sub)}</span>` : ''}</p>
    <p class="c-host">${h(f.host || f.ip)}</p>
    ${ended ? '<p class="c-ended">この通信は終わりました</p>' : ''}
    <dl class="c-rates"><div><dt>受信</dt><dd>${num(ended ? 0 : f.down)}</dd></div><div><dt>送信</dt><dd>${num(ended ? 0 : f.up)}</dd></div></dl>
    <dl class="c-meta">
      <div><dt>IP アドレス</dt><dd>${h(f.ip)}</dd></div>
      <div><dt>方式</dt><dd>${h(f.protos.join('・'))}　${h(f.ports.slice(0, 4).join('・'))}${f.ports.length > 4 ? ' ほか' : ''} 番</dd></div>
      <div><dt>距離</dt><dd>${dist}</dd></div>
    </dl>
    <button type="button" class="c-close">閉じる</button>`;
  card.querySelector('.c-close').onclick = () => globe.select(null);
}

globe.on('select', f => {
  const card = $('card');
  state.selected = f?.id ?? null;
  if (f) {
    state.lastSelectedFlow = f;
    renderCard();
    card.hidden = false;
    requestAnimationFrame(() => card.classList.add('open'));
  } else {
    card.classList.remove('open');
    setTimeout(() => { if (!state.selected) card.hidden = true; }, 260);
  }
});

const leader = $('leader'), line = $('leaderLine'), dot = $('leaderDot');
globe.onFrame(() => {
  const card = $('card');
  const p = state.selected && !card.hidden ? globe.screenPos(state.selected) : null;
  if (!p) { leader.classList.remove('on'); return; }
  const r = card.getBoundingClientRect();
  const x2 = p.x > r.left + r.width / 2 ? r.right : r.left;
  const y2 = Math.min(Math.max(p.y, r.top + 24), r.bottom - 24);
  line.setAttribute('x1', p.x); line.setAttribute('y1', p.y); line.setAttribute('x2', x2); line.setAttribute('y2', y2);
  dot.setAttribute('cx', p.x); dot.setAttribute('cy', p.y);
  leader.classList.toggle('on', p.facing);
});

function renderOriginButton() {
  $('originName').textContent = state.origin?.name ?? '未設定';
}

function renderCities(filter = '') {
  const q = normalizeSearch(filter);
  const list = state.cities.filter(c => !q || [c.name, c.country, c.region, c.id].some(v => v && normalizeSearch(v).includes(q)));
  $('cityList').innerHTML = list.length
    ? list.map(c => `<li><button type="button" class="city" data-id="${h(c.id)}" aria-current="${state.origin?.id === c.id}">${h(c.name)}<small>${h(c.region ?? c.country)}</small></button></li>`).join('')
    : '<li class="city-empty">見つかりません。別の書き方で探してください（例：大阪、ロンドン）。</li>';
}

function openOrigin() {
  $('citySearch').value = '';
  renderCities();
  $('originClose').hidden = !state.origin;
  if (!$('originDlg').open) $('originDlg').showModal();
  $('citySearch').focus();
}

$('citySearch').addEventListener('input', e => renderCities(e.target.value));
$('citySearch').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); $('cityList').querySelector('button')?.click(); }
  if (e.key === 'ArrowDown') { e.preventDefault(); $('cityList').querySelector('button')?.focus(); }
});
$('cityList').addEventListener('keydown', e => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const items = [...$('cityList').querySelectorAll('button')];
  const i = items.indexOf(document.activeElement);
  const next = e.key === 'ArrowDown' ? items[Math.min(items.length - 1, i + 1)] : (i <= 0 ? $('citySearch') : items[i - 1]);
  next?.focus();
});
$('cityList').addEventListener('click', e => {
  const b = e.target.closest('button[data-id]');
  if (!b) return;
  state.originPending = true;
  source.send({ type: 'setOrigin', id: b.dataset.id });
  $('originDlg').close();
  maybeAskGeo();
});
$('originDlg').addEventListener('cancel', e => { if (!state.origin) e.preventDefault(); });
$('originDlg').addEventListener('keydown', e => { if (e.key === 'Escape' && !state.origin) e.preventDefault(); });
$('originDlg').addEventListener('close', () => { if (!state.origin && !state.originPending) setTimeout(openOrigin, 0); });
$('originClose').addEventListener('click', () => $('originDlg').close());
$('originBtn').addEventListener('click', openOrigin);
$('setOrigin').addEventListener('click', () => { $('settings').close(); openOrigin(); });

let geoAsked = false;
function maybeAskGeo() {
  if (geoAsked || !state.geo || state.geo.status !== 'missing' || $('originDlg').open) return;
  geoAsked = true;
  $('geoDlg').showModal();
}
$('geoYes').addEventListener('click', () => { source.send({ type: 'geo', action: 'download' }); $('geoDlg').close(); });
$('geoNo').addEventListener('click', () => { source.send({ type: 'geo', action: 'decline' }); $('geoDlg').close(); });
$('geoDlg').addEventListener('cancel', () => source.send({ type: 'geo', action: 'decline' }));

function geoText(g) {
  if (!g) return '';
  switch (g.status) {
    case 'ready': return `取り込み済み（${g.updated ?? '日付不明'} 版）`;
    case 'downloading': return `取り込み中… ${Math.round((g.progress ?? 0) * 100)}%`;
    case 'declined': return '取り込んでいません。国と都市は表示されません。';
    case 'error': return `取り込めませんでした：${g.message ?? '原因不明'}`;
    default: return 'まだ取り込んでいません。国と都市は表示されません。';
  }
}

function renderGeo() {
  const g = state.geo;
  $('geoStatus').textContent = geoText(g);
  $('geoBtn').textContent = g?.status === 'ready' ? '最新の版に更新する' : '取り込む';
  $('geoBtn').disabled = g?.status === 'downloading';
  const toast = $('toast');
  if (g?.status === 'downloading' || g?.status === 'error') {
    toast.hidden = false;
    toast.textContent = g.status === 'error' ? `位置データを取り込めませんでした：${g.message ?? ''}` : `位置データを取り込んでいます… ${Math.round((g.progress ?? 0) * 100)}%`;
    toast.classList.toggle('err', g.status === 'error');
  } else toast.hidden = true;
}
$('geoBtn').addEventListener('click', () => source.send({ type: 'geo', action: 'download' }));

$('settingsBtn').addEventListener('click', () => {
  document.querySelector(`input[name=theme][value="${state.theme}"]`).checked = true;
  $('settingsOrigin').textContent = state.origin?.name ?? '未設定';
  renderGeo();
  $('settings').showModal();
});
$('settingsClose').addEventListener('click', () => $('settings').close());
document.querySelectorAll('input[name=theme]').forEach(r => r.addEventListener('change', () => {
  state.theme = r.value;
  source.send({ type: 'setTheme', theme: r.value });
  applyTheme();
}));

for (const a of document.querySelectorAll('a[data-external]')) {
  a.addEventListener('click', e => {
    if (!host) return;
    e.preventDefault();
    source.send({ type: 'openUrl', url: a.href });
  });
}

document.addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]')) return;
  if (e.target.closest?.('input, textarea')) return;
  if (e.key === 'Escape' && state.selected) { globe.select(null); return; }
  const step = e.shiftKey ? 15 : 5;
  const keys = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
  if (keys[e.key] && (e.target === document.body || e.target.id === 'stage')) { e.preventDefault(); globe.rotateBy(...keys[e.key]); }
});

source.onMessage(msg => {
  if (msg.type === 'state') {
    state.version = msg.version || state.version;
    $('ver').textContent = `v${state.version}`;
    if (msg.theme && msg.theme !== state.theme) { state.theme = msg.theme; applyTheme(); }
    state.cities = msg.cities || state.cities;
    state.geo = msg.geo;
    state.needsOrigin = msg.needsOrigin;
    renderGeo();
    if (msg.needsOrigin) openOrigin();
    else maybeAskGeo();
    renderLegend();
  } else if (msg.type === 'snapshot') {
    state.flows = msg.flows;
    if (msg.origin && msg.origin.id !== state.origin?.id) { state.origin = msg.origin; globe.setOrigin(msg.origin); renderOriginButton(); }
    renderTotals(msg.totals);
    globe.update(msg.flows);
    renderLegend();
    if (state.selected) renderCard();
    $('empty').hidden = msg.flows.length > 0 || !state.origin;
  } else if (msg.type === 'fatal') {
    $('fatalMsg').textContent = msg.message;
    $('fatal').hidden = false;
  }
});

$('ver').textContent = `v${version}`;
$('repo').href = REPO;
applyTheme();
renderOriginButton();
source.start();
window.__po = { globe, state, source };
document.body.classList.add('ready');
