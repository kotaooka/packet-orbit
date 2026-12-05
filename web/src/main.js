import { Globe } from './globe.js';
import { MapView } from './mapview.js';
import { FlowView } from './flowview.js';
import { connect } from './bridge.js';
import { colorFor } from './palette.js';
import { fmtRate, distanceKm, escapeHtml as h, groupByApp, normalizeSearch } from './format.js';
import { matchesQuery, ranking, appDetail, SeriesBuffer, sparkPath, fmtBytes, fmtDuration, orgLabel, cardTitle } from './model.js';
import { loadCountries, countryAt, flowsInCountry } from './countries.js';
import { startStars } from './stars.js';

const REPO = 'https://github.com/kotaooka/packet-orbit';
const $ = id => document.getElementById(id);
const version = document.documentElement.dataset.version || '0.0.0';
const mqDark = matchMedia('(prefers-color-scheme: dark)');
const mqMotion = matchMedia('(prefers-reduced-motion: reduce)');

const state = {
  theme: 'system', flows: [], origin: null, filter: null, query: '', selected: null, cities: [], geo: null, needsOrigin: false, version,
  side: 'legend', rankBy: 'peer', rankMode: 'now', country: null, countries: [], paused: false, pending: null,
  series: new SeriesBuffer(60), proc: new Map(), now: Date.now(),
};
const { source, host } = connect(version);

function resolvedTheme() {
  return state.theme === 'system' ? (mqDark.matches ? 'dark' : 'light') : state.theme;
}

function num(b) {
  const [n, u] = fmtRate(b);
  return `<b class="num">${n}</b><span class="unit">${u}</span>`;
}

const globe = new Globe($('stage'), { theme: resolvedTheme(), reducedMotion: mqMotion.matches, daylight: true, effects: true });
const views = {
  globe,
  map: new MapView($('mapStage'), { theme: resolvedTheme(), reducedMotion: mqMotion.matches }),
  flow: new FlowView($('flowStage'), { theme: resolvedTheme(), reducedMotion: mqMotion.matches }),
};
const STAGES = { globe: 'stage', map: 'mapStage', flow: 'flowStage' };
let view = globe;
const each = fn => Object.values(views).forEach(fn);
startStars(() => resolvedTheme(), () => mqMotion.matches);

function applyTheme() {
  const t = resolvedTheme();
  document.documentElement.dataset.theme = t;
  each(v => v.setTheme(t));
  renderLegend();
  if (state.selected) renderCard();
}
mqDark.addEventListener('change', applyTheme);
mqMotion.addEventListener('change', () => each(v => v.setReducedMotion(mqMotion.matches)));

function renderTotals(t) {
  $('totDown').innerHTML = num(t.down);
  $('totUp').innerHTML = num(t.up);
  $('totCount').textContent = String(t.count);
}

function predicate(f) {
  return (!state.filter || f.app === state.filter) && matchesQuery(f, state.query);
}

function applyFilter() {
  const active = state.filter || normalizeSearch(state.query);
  each(v => v.setFilter(active ? predicate : null));
  const q = normalizeSearch(state.query);
  $('searchCount').textContent = q ? `${state.flows.filter(predicate).length} 件` : '';
}

function bars(rows, value, color) {
  const max = rows[0] ? value(rows[0]) || 1 : 1;
  return rows.map(r => `<span class="meter" aria-hidden="true"><i style="width:${Math.max(3, Math.sqrt(value(r) / max) * 100)}%${color ? `;background:${color(r)}` : ''}"></i></span>`);
}

function peerRow(f, theme, sub) {
  return `<li><button type="button" class="peer" data-id="${h(f.id)}" style="--c:${colorFor(f.app, theme)}">
    <span class="sw" aria-hidden="true"></span><span class="nm">${h(f.host || f.ip)}${sub ? `<small>${h(sub)}</small>` : ''}</span><span class="rt">${num(f.down + f.up)}</span></button></li>`;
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
  notes.push('アプリを押すとその通信だけを表示します。線や国を押すと詳細を表示します。');
  $('legendNote').textContent = notes.join('');
  if (state.filter && !groups.some(g => g.app === state.filter)) { setFilter(null); return; }
  renderAppDetail();
  renderSide();
}

function renderAppDetail() {
  const el = $('appDetail');
  const d = state.filter ? appDetail(state.flows, state.filter) : null;
  el.hidden = !d;
  if (!d) return;
  const theme = resolvedTheme();
  const c = colorFor(d.app, theme);
  const cm = bars(d.countries, r => r.rate);
  el.style.setProperty('--c', c);
  el.innerHTML = `
    <h3><span class="sw" aria-hidden="true"></span>${h(d.name)} の詳細</h3>
    <dl class="mini"><div><dt>接続</dt><dd><b class="num">${d.count}</b> 件</dd></div><div><dt>受信</dt><dd>${num(d.down)}</dd></div><div><dt>送信</dt><dd>${num(d.up)}</dd></div></dl>
    <h4>国別</h4>
    <ul class="bars">${d.countries.slice(0, 6).map((r, i) => `<li><span>${h(r.country)}</span><span>${num(r.rate)}</span>${cm[i]}</li>`).join('')}</ul>
    <h4>相手（量の順）</h4>
    <ul class="peers">${d.peers.map(f => peerRow(f, theme, f.country)).join('')}</ul>`;
}

function setFilter(app) {
  state.filter = app;
  if (app && state.side !== 'legend') closeSide();
  applyFilter();
  renderLegend();
}

$('appList').addEventListener('click', e => {
  const b = e.target.closest('button[data-app]');
  if (b) setFilter(state.filter === b.dataset.app ? null : b.dataset.app);
});

$('legend').addEventListener('click', e => {
  const p = e.target.closest('button.peer[data-id]');
  if (p) { selectFlow(p.dataset.id); return; }
  if (e.target.closest('[data-close]')) closeSide();
});

function selectFlow(id) {
  if (state.filter && !predicate(state.flows.find(f => f.id === id) ?? {})) { state.filter = null; }
  if (normalizeSearch(state.query) && !predicate(state.flows.find(f => f.id === id) ?? {})) { state.query = ''; $('search').value = ''; }
  applyFilter();
  renderLegend();
  view.select(id);
}

function openSide(kind) {
  state.side = kind;
  $('rankBtn').setAttribute('aria-pressed', String(kind === 'rank'));
  if (kind !== 'country') { state.country = null; each(v => v.highlightCountry(null)); }
  renderSide();
}

function closeSide() {
  if (state.side === 'country') each(v => v.highlightCountry(null));
  state.country = null;
  openSide('legend');
}

function renderSide() {
  const side = state.side;
  $('legendView').hidden = side !== 'legend';
  $('rankView').hidden = side !== 'rank';
  $('countryView').hidden = side !== 'country';
  $('legend').hidden = side === 'legend' && state.flows.length === 0;
  if (side === 'rank') renderRank();
  if (side === 'country') renderCountry();
}

function renderRank() {
  const by = state.rankBy, mode = state.rankMode;
  const rows = ranking(state.flows.filter(predicate), by, mode);
  const theme = resolvedTheme();
  const max = rows[0]?.value || 1;
  $('rankList').innerHTML = rows.length ? rows.map((r, i) => {
    const sub = by === 'peer' ? `${r.flow.appName}・${r.flow.country}` : `${r.count} 件`;
    const c = by === 'country' ? 'var(--accent)' : colorFor(r.flow.app, theme);
    const val = mode === 'total' ? bytes(r.value) : num(r.value);
    return `<li><button type="button" class="app rank-row" data-kind="${by}" data-key="${h(r.key)}" style="--c:${c}">
      <span class="sw" aria-hidden="true"></span>
      <span class="nm"><span class="no">${i + 1}</span><span class="lb"><span>${h(r.label)}</span><small>${h(sub)}</small></span></span>
      <span class="rt">${val}</span>
      <span class="meter" aria-hidden="true"><i style="width:${Math.max(3, (r.value / max) * 100)}%"></i></span>
    </button></li>`;
  }).join('') : '<li class="empty-note">まだ通信がありません。</li>';
}

document.querySelectorAll('input[name=rankBy], input[name=rankMode]').forEach(r => r.addEventListener('change', () => {
  state[r.name] = r.value;
  renderRank();
}));

$('rankList').addEventListener('click', e => {
  const b = e.target.closest('.rank-row');
  if (!b) return;
  const { kind, key } = b.dataset;
  if (kind === 'peer') { closeSide(); selectFlow(key); }
  else if (kind === 'app') { closeSide(); setFilter(key); }
  else {
    const f = state.flows.find(x => x.country === key && x.lat != null);
    const feat = f && countryAt(state.countries, f.lat, f.lon);
    openCountry(feat, key);
  }
});

$('rankBtn').addEventListener('click', () => (state.side === 'rank' ? closeSide() : openSide('rank')));

function openCountry(feat, name) {
  state.country = { feature: feat, name: name ?? null };
  openSide('country');
  state.country = { feature: feat, name: name ?? null };
  each(v => v.highlightCountry(feat));
  renderCountry();
}

function renderCountry() {
  const c = state.country;
  if (!c) return;
  const flows = c.feature ? flowsInCountry(c.feature, state.flows) : state.flows.filter(f => f.country === c.name && f.kind === 'public');
  flows.sort((a, b) => b.down + b.up - (a.down + a.up));
  const name = flows[0]?.country || c.name || c.feature?.properties?.name || '国';
  const theme = resolvedTheme();
  const total = flows.reduce((s, f) => s + f.down + f.up, 0);
  $('countryView').innerHTML = `
    <div class="side-head"><h2>${h(name)}</h2><button type="button" class="c-close" data-close>閉じる</button></div>
    ${flows.length ? `<dl class="mini" style="margin:0 6px 8px"><div><dt>相手</dt><dd><b class="num">${flows.length}</b> 件</dd></div><div><dt>合計</dt><dd>${num(total)}</dd></div></dl>
    <ul class="peers">${flows.map(f => peerRow(f, theme, f.appName)).join('')}</ul>` : '<p class="empty-note">この国との通信はありません。</p>'}`;
}

each(v => v.on('country', p => {
  if (v !== view || !p) return;
  if (p.name) {
    const f = p.flow;
    openCountry(f && f.lat != null ? countryAt(state.countries, f.lat, f.lon) : null, p.name);
    return;
  }
  const feat = countryAt(state.countries, p.lat, p.lon);
  if (!feat) { if (state.side === 'country') closeSide(); return; }
  openCountry(feat, null);
}));

const COPY = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8"/></svg>';
const copyBtn = (key, label) => `<button type="button" class="copy" data-copy="${key}" aria-label="${label}をコピー" title="コピー">${COPY}</button>`;

function bytes(b) {
  const [n, u] = fmtBytes(b);
  return `<b class="num">${n}</b><span class="unit">${u}</span>`;
}

function seenText(iso) {
  const t = Date.parse(iso ?? '');
  if (!Number.isFinite(t) || t < Date.UTC(2000, 0, 1)) return null;
  const d = new Date(t), now = new Date();
  const hm = d.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return d.toDateString() === now.toDateString() ? hm : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}

function currentFlow() {
  return state.flows.find(x => x.id === state.selected) || state.lastSelectedFlow;
}

function renderCard() {
  const card = $('card');
  const f = currentFlow();
  if (!f) return;
  const t = cardTitle(f);
  card.style.setProperty('--c', colorFor(f.app, resolvedTheme()));
  card.dataset.id = f.id;
  const org = orgLabel(f);
  card.innerHTML = `
    <div class="c-app"><span class="sw" aria-hidden="true"></span>${h(f.appName)}<small>${h(f.exe)}</small></div>
    <h2 class="c-title">${h(t.title)}</h2>
    <p class="c-place">${h(t.place)}${t.sub ? `<span>${h(t.sub)}</span>` : ''}</p>
    <p class="c-ended" hidden>この通信は終わりました</p>
    <dl class="c-rates"><div><dt>受信</dt><dd data-f="down"></dd></div><div><dt>送信</dt><dd data-f="up"></dd></div></dl>
    <svg class="spark" viewBox="0 0 300 44" preserveAspectRatio="none" aria-hidden="true"><path class="up"></path><path class="down"></path></svg>
    <div class="spark-legend"><span>直近 60 秒</span><span>実線 受信・点線 送信</span></div>
    <dl class="c-sec">
      <div><dt>通算の受信</dt><dd data-f="totalDown"></dd></div>
      <div><dt>通算の送信</dt><dd data-f="totalUp"></dd></div>
      <div><dt>最初に見えた時刻</dt><dd data-f="seen"></dd></div>
      <div><dt>つながっている時間</dt><dd data-f="dur"></dd></div>
    </dl>
    <dl class="c-sec">
      ${f.host ? `<div class="wide"><dt>ホスト名</dt><dd><span>${h(f.host)}</span>${copyBtn('host', 'ホスト名')}</dd></div>` : ''}
      <div><dt>IP アドレス</dt><dd><span>${h(f.ip)}</span>${copyBtn('ip', 'IP アドレス')}</dd></div>
      <div><dt>距離</dt><dd data-f="dist"></dd></div>
      ${org ? `<div class="wide"><dt>運営元</dt><dd><span>${h(org)}</span>${copyBtn('org', '運営元')}</dd></div>` : ''}
      <div class="wide"><dt>方式</dt><dd>${h(f.protos.join('・'))}　${h(f.ports.slice(0, 4).join('・'))}${f.ports.length > 4 ? ' ほか' : ''} 番</dd></div>
    </dl>
    <dl class="c-sec c-proc">
      <div class="wide"><dt>実行ファイルの場所</dt><dd class="c-path">調べています…</dd></div>
      <div><dt>プロセス ID</dt><dd class="c-pid num">${f.pid ? f.pid : '—'}</dd></div>
      <div><dt>デジタル署名</dt><dd class="c-sign">—</dd></div>
    </dl>
    <div class="c-actions"><button type="button" class="btn c-reveal" hidden>場所を開く</button></div>
    <button type="button" class="c-close">閉じる</button>`;
  card.querySelector('.c-close').onclick = () => view.select(null);
  renderProc();
  updateCard();
}

function updateCard() {
  const card = $('card');
  const f = currentFlow();
  if (!f || card.dataset.id !== f.id) return;
  const ended = !state.flows.some(x => x.id === state.selected);
  card.querySelector('.c-ended').hidden = !ended;
  const set = (k, html) => { const el = card.querySelector(`[data-f="${k}"]`); if (el) el.innerHTML = html; };
  set('down', num(ended ? 0 : f.down));
  set('up', num(ended ? 0 : f.up));
  set('totalDown', bytes(f.totalDown ?? 0));
  set('totalUp', bytes(f.totalUp ?? 0));
  const seen = seenText(f.firstSeen);
  set('seen', seen ? `<span class="num">${seen}</span>` : '—');
  set('dur', seen ? h(fmtDuration(state.now - Date.parse(f.firstSeen))) : '—');
  set('dist', f.lat != null && state.origin && f.kind === 'public' ? `<span class="num">${distanceKm(state.origin, f).toLocaleString('ja-JP')}</span> km` : '—');
  const pts = state.series.get(f.id);
  const max = Math.max(1, ...pts.map(p => Math.max(p.down, p.up)));
  card.querySelector('.spark path.down').setAttribute('d', sparkPath(pts, 'down', 300, 44, max));
  card.querySelector('.spark path.up').setAttribute('d', sparkPath(pts, 'up', 300, 44, max));
}

function renderProc() {
  const card = $('card');
  const p = state.proc.get(state.selected);
  if (!p) return;
  card.querySelector('.c-path').textContent = p.path ?? '場所を調べられません（権限が足りないなど）';
  card.querySelector('.c-pid').textContent = p.pid ? String(p.pid) : '—';
  card.querySelector('.c-sign').textContent = p.signature === 'signed' ? (p.signer ?? '署名あり') : p.signature === 'unsigned' ? '署名なし' : p.path ? '署名を確かめられません' : '—';
  card.querySelector('.c-reveal').hidden = !p.path;
}

$('card').addEventListener('click', async e => {
  const f = currentFlow();
  if (!f) return;
  if (e.target.closest('.c-reveal')) { source.send({ type: 'reveal', id: f.id }); return; }
  const b = e.target.closest('button[data-copy]');
  if (!b) return;
  const text = { ip: f.ip, host: f.host, org: orgLabel(f) }[b.dataset.copy];
  if (!text) return;
  try { await navigator.clipboard.writeText(text); notify('コピーしました'); }
  catch { notify('コピーできませんでした', true); }
});

let noticeTimer;
function notify(text, err = false, ms = 2400) {
  const n = $('notice');
  n.textContent = text;
  n.classList.toggle('err', err);
  n.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { n.hidden = true; }, ms);
}

each(v => v.on('select', f => {
  if (v !== view) return;
  const card = $('card');
  state.selected = f?.id ?? null;
  if (f) {
    state.lastSelectedFlow = f;
    if (!state.proc.has(f.id)) source.send({ type: 'procInfo', id: f.id });
    renderCard();
    card.hidden = false;
    requestAnimationFrame(() => card.classList.add('open'));
  } else {
    card.classList.remove('open');
    setTimeout(() => { if (!state.selected) card.hidden = true; }, 260);
  }
}));

function setView(name, send = true) {
  if (!views[name]) return;
  if (name !== 'globe') stopCinema();
  const prev = view;
  view = views[name];
  state.view = name;
  for (const [k, v] of Object.entries(views)) {
    $(STAGES[k]).hidden = k !== name;
    v.setActive?.(k === name);
  }
  const radio = document.querySelector(`input[name=view][value="${name}"]`);
  if (radio) radio.checked = true;
  view.select(state.selected, { silent: true });
  if (send && prev !== view) source.send({ type: 'setView', view: name });
}
document.querySelectorAll('input[name=view]').forEach(r => r.addEventListener('change', () => setView(r.value)));
document.querySelectorAll('input[name=flowDir]').forEach(r => r.addEventListener('change', () => views.flow.setDir(r.value)));
views.flow.on('app', app => setFilter(state.filter === app ? null : app));

const cinema = { on: false, order: [], i: 0, timer: null, ms: 8000 };

function cineStep() {
  const ids = cinema.order;
  if (!ids.length) { stopCinema(); return; }
  const id = ids[cinema.i % ids.length];
  cinema.i++;
  const f = state.flows.find(x => x.id === id);
  if (!f || !globe.arcs.has(id)) { cinema.order = ids.filter(x => x !== id); cineStep(); return; }
  cinema.current = id;
  globe.select(id, { silent: true });
  if (mqMotion.matches) {
    $('stage').classList.add('fade');
    setTimeout(() => { globe.flyToArc(id, { dist: 4.3, instant: true }); $('stage').classList.remove('fade'); }, 300);
  } else globe.flyToArc(id, { dist: 4.3 });
  const t = cardTitle(f);
  const c = $('cine');
  c.style.setProperty('--c', colorFor(f.app, resolvedTheme()));
  c.style.setProperty('--cine-ms', `${cinema.ms}ms`);
  c.innerHTML = `<div class="c-app"><span class="sw" aria-hidden="true"></span>${h(f.appName)}</div>
    <div class="cine-title">${h(t.title)}</div>
    <div class="cine-sub"><span>${h(t.place)}${t.sub ? `・${h(t.sub)}` : ''}</span><span>${num(f.down + f.up)}</span></div>
    <div class="cine-bar" aria-hidden="true"><i></i></div>`;
  c.hidden = false;
  clearTimeout(cinema.timer);
  cinema.timer = setTimeout(cineStep, cinema.ms);
}

function startCinema() {
  if (view !== globe) setView('globe');
  if (state.selected) view.select(null);
  cinema.order = state.flows.filter(f => f.kind === 'public' && f.lat != null && predicate(f) && globe.arcs.get(f.id) && !globe.arcs.get(f.id).local).sort((a, b) => b.down + b.up - (a.down + a.up)).slice(0, 8).map(f => f.id);
  if (!cinema.order.length) { notify('巡る相手がいません'); return; }
  cinema.on = true;
  cinema.i = 0;
  $('cineBtn').setAttribute('aria-pressed', 'true');
  cineStep();
}

function stopCinema() {
  if (!cinema.on) return;
  cinema.on = false;
  clearTimeout(cinema.timer);
  cinema.current = null;
  $('cine').hidden = true;
  $('cineBtn').setAttribute('aria-pressed', 'false');
  globe.fly = null;
  globe.select(state.selected, { silent: true });
}

$('cineBtn').addEventListener('click', e => { e.stopPropagation(); cinema.on ? stopCinema() : startCinema(); });
for (const type of ['pointerdown', 'wheel']) document.addEventListener(type, e => { if (cinema.on && !e.target.closest?.('#cineBtn')) stopCinema(); }, { capture: true, passive: true });

function setPaused(p) {
  state.paused = p;
  $('pauseBtn').setAttribute('aria-pressed', String(p));
  $('pausedTag').hidden = !p;
  if (!p && state.pending) { const m = state.pending; state.pending = null; applySnapshot(m); }
}
$('pauseBtn').addEventListener('click', () => setPaused(!state.paused));

function openSearch() {
  $('searchBox').classList.add('open');
  $('search').focus();
  $('search').select();
}
$('searchBtn').addEventListener('click', () => ($('searchBox').classList.contains('open') && !state.query ? $('searchBox').classList.remove('open') : openSearch()));
$('search').addEventListener('input', e => { state.query = e.target.value; applyFilter(); });
$('search').addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  e.stopPropagation();
  state.query = '';
  e.target.value = '';
  applyFilter();
  $('searchBox').classList.remove('open');
  e.target.blur();
});
$('search').addEventListener('blur', () => { if (!state.query) $('searchBox').classList.remove('open'); });

function closeMenu() {
  $('exportMenu').hidden = true;
  $('exportBtn').setAttribute('aria-expanded', 'false');
}
$('exportBtn').addEventListener('click', e => {
  e.stopPropagation();
  const open = $('exportMenu').hidden;
  $('exportMenu').hidden = !open;
  $('exportBtn').setAttribute('aria-expanded', String(open));
  if (open) $('exportMenu').querySelector('button').focus();
});
$('exportMenu').addEventListener('click', e => {
  const b = e.target.closest('button[data-format]');
  if (!b) return;
  closeMenu();
  source.send({ type: 'exportNow', format: b.dataset.format });
});
document.addEventListener('click', e => { if (!e.target.closest('.menu-wrap')) closeMenu(); });

const leader = $('leader'), line = $('leaderLine'), dot = $('leaderDot');
each(v => v.onFrame(() => {
  if (v !== view) return;
  const card = $('card');
  const p = state.selected && !card.hidden ? view.screenPos(state.selected) : null;
  if (!p) { leader.classList.remove('on'); return; }
  const r = card.getBoundingClientRect();
  const x2 = p.x > r.left + r.width / 2 ? r.right : r.left;
  const y2 = Math.min(Math.max(p.y, r.top + 24), r.bottom - 24);
  line.setAttribute('x1', p.x); line.setAttribute('y1', p.y); line.setAttribute('x2', x2); line.setAttribute('y2', y2);
  dot.setAttribute('cx', p.x); dot.setAttribute('cy', p.y);
  leader.classList.toggle('on', p.facing);
}));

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
  if (cinema.on && !(e.key.toLowerCase() === 'c' && !e.ctrlKey && !e.metaKey && !e.altKey)) stopCinema();
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') { e.preventDefault(); openSearch(); return; }
  if (e.target.closest?.('input:not([type=radio]), textarea, select')) return;
  if (e.key === 'Escape') {
    if (!$('exportMenu').hidden) { closeMenu(); $('exportBtn').focus(); return; }
    if (state.selected) { view.select(null); return; }
    if (state.side !== 'legend') { closeSide(); return; }
    if (state.query) { state.query = ''; $('search').value = ''; $('searchBox').classList.remove('open'); applyFilter(); return; }
    if (state.filter) { setFilter(null); return; }
    return;
  }
  if (e.key === ' ' && !e.target.closest?.('button, a, [role=menuitem]')) { e.preventDefault(); setPaused(!state.paused); return; }
  const step = e.shiftKey ? 15 : 5;
  const keys = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
  if (e.key.toLowerCase() === 'c' && !e.ctrlKey && !e.altKey && !e.metaKey) { cinema.on ? stopCinema() : startCinema(); return; }
  if (['1', '2', '3'].includes(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) { setView(['globe', 'map', 'flow'][+e.key - 1]); return; }
  if (keys[e.key] && view.rotateBy && (e.target === document.body || Object.values(STAGES).includes(e.target.id))) { e.preventDefault(); view.rotateBy(...keys[e.key]); }
});

function applySnapshot(msg) {
  state.flows = msg.flows;
  state.now = Date.parse(msg.at ?? '') || Date.now();
  if (msg.origin && msg.origin.id !== state.origin?.id) { state.origin = msg.origin; each(v => v.setOrigin(msg.origin)); renderOriginButton(); }
  renderTotals(msg.totals);
  each(v => v.update(msg.flows));
  applyFilter();
  renderLegend();
  if (state.selected) updateCard();
  $('empty').hidden = msg.flows.length > 0 || !state.origin;
}

source.onMessage(msg => {
  if (msg.type === 'state') {
    state.version = msg.version || state.version;
    $('ver').textContent = `v${state.version}`;
    if (msg.theme && msg.theme !== state.theme) { state.theme = msg.theme; applyTheme(); }
    state.cities = msg.cities || state.cities;
    if (msg.view && msg.view !== state.view) setView(msg.view, false);
    state.geo = msg.geo;
    state.needsOrigin = msg.needsOrigin;
    renderGeo();
    if (msg.needsOrigin) openOrigin();
    else maybeAskGeo();
    renderLegend();
  } else if (msg.type === 'snapshot') {
    state.series.push(Date.parse(msg.at ?? '') || Date.now(), msg.flows);
    if (state.paused) { state.pending = msg; return; }
    applySnapshot(msg);
  } else if (msg.type === 'procInfo') {
    state.proc.set(msg.id, msg);
    if (msg.id === state.selected) renderProc();
  } else if (msg.type === 'saved') {
    if (msg.ok) notify(`保存しました：${msg.path}`, false, 5000);
  } else if (msg.type === 'notice') {
    notify(msg.message, true, 6000);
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
loadCountries('./countries.json').then(list => { state.countries = list; window.__po.countries = list; views.map.setCountries(list); }).catch(() => {});
setView('globe', false);
window.__po = { globe, views, state, source, cinema, get view() { return view; } };
document.body.classList.add('ready');
