import { Globe } from './globe.js';
import { MapView } from './mapview.js';
import { FlowView } from './flowview.js';
import { connect } from './bridge.js';
import { colorFor } from './palette.js';
import { fmtRate, distanceKm, escapeHtml as h, groupByApp, normalizeSearch } from './format.js';
import { matchesQuery, ranking, appDetail, SeriesBuffer, sparkPath, fmtBytes, fmtDuration, orgLabel, cardTitle } from './model.js';
import { loadCountries, countryAt, flowsInCountry } from './countries.js';
import { startStars } from './stars.js';
import { t, setLang, getLang, guessLang, localizeFlow, cityName, cityPlace, fmtNumber, fmtStamp as stampOf, fmtClock, onLangChange } from './i18n.js';

const REPO = 'https://github.com/kotaooka/packet-orbit';
setLang(guessLang());
const $ = id => document.getElementById(id);
const version = document.documentElement.dataset.version || '0.0.0';
const mqDark = matchMedia('(prefers-color-scheme: dark)');
const mqMotion = matchMedia('(prefers-reduced-motion: reduce)');

const state = {
  theme: 'system', flows: [], origin: null, filter: null, query: '', selected: null, cities: [], geo: null, needsOrigin: false, version,
  side: 'legend', appSort: 'rate', earth: null, clouds: null, cloudSrc: null, rankBy: 'peer', rankMode: 'now', rankPeriod: '1h', period: { key: null, rows: null, from: 0, to: 0 }, country: null, countries: [], paused: false, pending: null,
  series: new SeriesBuffer(60), proc: new Map(), now: Date.now(),
  language: 'auto', checkUpdates: true, skippedVersion: null, update: null, lastShown: null,
};
const { source, host } = connect(version);

function resolvedTheme() {
  return state.theme === 'system' ? (mqDark.matches ? 'dark' : 'light') : state.theme;
}

function num(b) {
  const [n, u] = fmtRate(b);
  return `<b class="num">${n}</b><span class="unit">${u}</span>`;
}

const globe = new Globe($('stage'), { theme: resolvedTheme(), reducedMotion: mqMotion.matches, daylight: true, effects: true, earth: 'real', clouds: 'bundled' });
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
  $('searchCount').textContent = q ? t('search.count', { count: state.flows.filter(predicate).length }) : '';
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
  const groups = groupByApp(state.flows, state.appSort);
  const max = Math.max(1, ...groups.map(g => g.rate));
  const theme = resolvedTheme();
  $('appList').innerHTML = groups.map(g => `
    <li><button type="button" class="app${state.filter === g.app ? ' on' : ''}${state.filter && state.filter !== g.app ? ' off' : ''}" data-app="${h(g.app)}" aria-pressed="${state.filter === g.app}" style="--c:${colorFor(g.app, theme)}">
      <span class="sw" aria-hidden="true"></span>
      <span class="nm" title="${h(`${g.name} · ${t('conns', { count: g.count })}`)}"><span class="n">${h(g.name)}</span><small>${h(t('conns.short', { count: g.count }))}</small></span>
      <span class="rt">${num(g.rate)}</span>
      <span class="meter" aria-hidden="true"><i style="width:${Math.max(3, Math.sqrt(g.rate / max) * 100)}%"></i></span>
    </button></li>`).join('');
  const priv = state.flows.filter(f => f.kind === 'private').length;
  const unknown = state.flows.filter(f => f.kind === 'unknown').length;
  const notes = [];
  if (priv) notes.push(t('note.private', { count: priv }));
  if (unknown) notes.push(t('note.unknown', { count: unknown }));
  if (state.geo && state.geo.status !== 'ready') notes.push(t('note.noGeo'));
  notes.push(t('note.click'));
  $('legendNote').textContent = notes.join(t('sentence.sep'));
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
    <h3><span class="sw" aria-hidden="true"></span>${h(t('app.detail', { name: d.name }))}</h3>
    <dl class="mini"><div><dt>${h(t('app.conns'))}</dt><dd><b class="num">${d.count}</b>${h(t('app.count'))}</dd></div><div><dt>${h(t('down'))}</dt><dd>${num(d.down)}</dd></div><div><dt>${h(t('up'))}</dt><dd>${num(d.up)}</dd></div></dl>
    <h4>${h(t('app.byCountry'))}</h4>
    <ul class="bars">${d.countries.slice(0, 6).map((r, i) => `<li><span>${h(r.country)}</span><span>${num(r.rate)}</span>${cm[i]}</li>`).join('')}</ul>
    <h4>${h(t('app.peers'))}</h4>
    <ul class="peers">${d.peers.map(f => peerRow(f, theme, f.country)).join('')}</ul>`;
}

function setFilter(app) {
  state.filter = app;
  if (app && state.side !== 'legend') closeSide();
  applyFilter();
  renderLegend();
}

function setEarth(v, send = true) {
  state.earth = v;
  const r = document.querySelector(`input[name=earth][value="${v}"]`);
  if (r) r.checked = true;
  document.querySelectorAll('input[name=clouds]').forEach(c => { c.disabled = v !== 'real'; });
  globe.setEarth(v);
  if (send) source.send({ type: 'setEarth', earth: v });
}

function setClouds(v, send = true) {
  state.clouds = v;
  const r = document.querySelector(`input[name=clouds][value="${v}"]`);
  if (r) r.checked = true;
  globe.setClouds(v, state.cloudSrc);
  if (send) source.send({ type: 'setClouds', clouds: v });
}

globe.on('earth', v => setEarth(v, false));
document.querySelectorAll('input[name=earth]').forEach(r => r.addEventListener('change', () => setEarth(r.value)));
document.querySelectorAll('input[name=clouds]').forEach(r => r.addEventListener('change', () => setClouds(r.value)));

function setAppSort(sort, send = true) {
  state.appSort = sort;
  const r = document.querySelector(`input[name=appSort][value="${sort}"]`);
  if (r) r.checked = true;
  if (send) source.send({ type: 'setAppSort', sort });
  renderLegend();
}
document.querySelectorAll('input[name=appSort]').forEach(r => r.addEventListener('change', () => setAppSort(r.value)));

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
  if (kind === 'rank') requestPeriod();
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

function periodRange() {
  const h = state.history;
  const end = h?.source === 'local' ? Date.now() : (h?.last ?? Date.now()) + 10000;
  const day = 86400000;
  const p = state.rankPeriod;
  const from = p === 'today' ? new Date(end).setHours(0, 0, 0, 0) : end - (p === '30d' ? 30 * day : p === '7d' ? 7 * day : 3600000);
  return { from, to: end };
}

let periodSeq = 0;
function requestPeriod() {
  if (state.rankMode !== 'period' || state.side !== 'rank' || !state.history) return;
  const { from, to } = periodRange();
  const key = `p${++periodSeq}`;
  state.period = { key, rows: state.period.rows, from, to };
  source.send({ type: 'history', action: 'totals', from, to, key });
}
setInterval(() => { if (state.history?.source === 'local') requestPeriod(); }, 30000);

function renderRank() {
  const by = state.rankBy, mode = state.rankMode;
  const period = mode === 'period';
  $('rankPeriod').hidden = !period;
  $('rankRange').hidden = !period || !state.history;
  if (period) $('rankRange').textContent = t('rank.range', { from: fmtStamp(state.period.from, false), to: fmtStamp(state.period.to, false) });
  if (period && (!state.history || !state.period.rows)) {
    $('rankList').innerHTML = `<li class="empty-note">${h(state.history ? t('rank.busy') : t('rank.noRecord'))}</li>`;
    return;
  }
  const rows = ranking((period ? state.period.rows : state.flows).filter(predicate), by, period ? 'total' : mode);
  const theme = resolvedTheme();
  const max = rows[0]?.value || 1;
  $('rankList').innerHTML = rows.length ? rows.map((r, i) => {
    const sub = by === 'peer' ? [r.flow.appName, r.flow.country].join(t('list.sep')) : t('conns', { count: r.count });
    const c = by === 'country' ? 'var(--accent)' : colorFor(r.flow.app, theme);
    const val = mode === 'now' ? num(r.value) : bytes(r.value);
    return `<li><button type="button" class="app rank-row" data-kind="${by}" data-key="${h(r.key)}" style="--c:${c}">
      <span class="sw" aria-hidden="true"></span>
      <span class="nm"><span class="no">${i + 1}</span><span class="lb"><span>${h(r.label)}</span><small>${h(sub)}</small></span></span>
      <span class="rt">${val}</span>
      <span class="meter" aria-hidden="true"><i style="width:${Math.max(3, (r.value / max) * 100)}%"></i></span>
    </button></li>`;
  }).join('') : `<li class="empty-note">${h(period ? t('rank.emptyPeriod') : t('rank.empty'))}</li>`;
}

document.querySelectorAll('input[name=rankBy], input[name=rankMode], input[name=rankPeriod]').forEach(r => r.addEventListener('change', () => {
  state[r.name] = r.value;
  if (r.name !== 'rankBy') { state.period.rows = null; requestPeriod(); }
  renderRank();
}));

$('rankList').addEventListener('click', e => {
  const b = e.target.closest('.rank-row');
  if (!b) return;
  const { kind, key } = b.dataset;
  if (kind === 'peer') { if (!state.flows.some(f => f.id === key)) return; closeSide(); selectFlow(key); }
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
  const name = flows[0]?.country || c.name || c.feature?.properties?.name || t('country');
  const theme = resolvedTheme();
  const total = flows.reduce((s, f) => s + f.down + f.up, 0);
  $('countryView').innerHTML = `
    <div class="side-head"><h2>${h(name)}</h2><button type="button" class="c-close" data-close>${h(t('close'))}</button></div>
    ${flows.length ? `<dl class="mini" style="margin:0 6px 8px"><div><dt>${h(t('peers'))}</dt><dd><b class="num">${flows.length}</b></dd></div><div><dt>${h(t('country.total'))}</dt><dd>${num(total)}</dd></div></dl>
    <ul class="peers">${flows.map(f => peerRow(f, theme, f.appName)).join('')}</ul>` : `<p class="empty-note">${h(t('country.none'))}</p>`}`;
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
const breakable = s => h(s).replace(/([./-])/g, '$1<wbr>');
const copyBtn = (key, label) => `<button type="button" class="copy" data-copy="${key}" aria-label="${h(t('copy.label', { label }))}" title="${h(t('copy'))}">${COPY}</button>`;

function bytes(b) {
  const [n, u] = fmtBytes(b);
  return `<b class="num">${n}</b><span class="unit">${u}</span>`;
}

function seenText(iso) {
  const t = Date.parse(iso ?? '');
  if (!Number.isFinite(t) || t < Date.UTC(2000, 0, 1)) return null;
  return new Date(t).toDateString() === new Date().toDateString() ? fmtClock(t) : fmtStamp(t);
}

function currentFlow() {
  return state.flows.find(x => x.id === state.selected) || state.lastSelectedFlow;
}

function renderCard() {
  const card = $('card');
  const f = currentFlow();
  if (!f) return;
  const ct = cardTitle(f);
  card.style.setProperty('--c', colorFor(f.app, resolvedTheme()));
  card.dataset.id = f.id;
  const org = orgLabel(f);
  card.innerHTML = `
    <div class="c-app"><span class="sw" aria-hidden="true"></span>${h(f.appName)}<small>${h(f.exe)}</small></div>
    <h2 class="c-title">${breakable(ct.title)}</h2>
    <p class="c-place">${h(ct.place)}${ct.sub ? `<span>${h(ct.sub)}</span>` : ''}</p>
    <p class="c-ended" hidden>${h(t('card.ended'))}</p>
    <dl class="c-rates"><div><dt>${h(t('down'))}</dt><dd data-f="down"></dd></div><div><dt>${h(t('up'))}</dt><dd data-f="up"></dd></div></dl>
    <svg class="spark" viewBox="0 0 300 44" preserveAspectRatio="none" aria-hidden="true"><path class="up"></path><path class="down"></path></svg>
    <div class="spark-legend"><span class="spark-span">${h(t('card.last60'))}</span><span>${h(t('card.legend'))}</span></div>
    <dl class="c-sec c-totals">
      <div><dt>${h(t('card.totalDown'))}</dt><dd data-f="totalDown"></dd></div>
      <div><dt>${h(t('card.totalUp'))}</dt><dd data-f="totalUp"></dd></div>
      <div><dt>${h(t('card.seen'))}</dt><dd data-f="seen"></dd></div>
      <div><dt>${h(t('card.dur'))}</dt><dd data-f="dur"></dd></div>
    </dl>
    <dl class="c-sec">
      ${f.host ? `<div class="wide"><dt>${h(t('card.host'))}</dt><dd><span>${h(f.host)}</span>${copyBtn('host', t('card.host'))}</dd></div>` : ''}
      <div><dt>${h(t('card.ip'))}</dt><dd><span>${h(f.ip)}</span>${copyBtn('ip', t('card.ip'))}</dd></div>
      <div><dt>${h(t('card.dist'))}</dt><dd data-f="dist"></dd></div>
      ${org ? `<div class="wide"><dt>${h(t('card.org'))}</dt><dd><span>${h(org)}</span>${copyBtn('org', t('card.org'))}</dd></div>` : ''}
      <div class="wide"><dt>${h(t('card.proto'))}</dt><dd>${h(f.protos.join(t('list.sep')))}　${h(t('card.ports', { list: f.ports.slice(0, 4).join(t('list.sep')), more: f.ports.length > 4 ? t('card.more') : '' }))}</dd></div>
    </dl>
    <dl class="c-sec c-proc">
      <div class="wide"><dt>${h(t('card.path'))}</dt><dd class="c-path">${h(t('card.looking'))}</dd></div>
      <div><dt>${h(t('card.pid'))}</dt><dd class="c-pid num">${f.pid ? f.pid : '—'}</dd></div>
      <div><dt>${h(t('card.sign'))}</dt><dd class="c-sign">—</dd></div>
    </dl>
    <div class="c-actions"><button type="button" class="btn c-reveal" hidden>${h(t('card.reveal'))}</button></div>
    <button type="button" class="c-close">${h(t('close'))}</button>`;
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
  set('dist', f.lat != null && state.origin && f.kind === 'public' ? `<span class="num">${fmtNumber(distanceKm(state.origin, f))}</span> km` : '—');
  card.querySelector('.c-totals').hidden = replay.on;
  card.querySelector('.c-proc').hidden = replay.on && !state.proc.has(f.id);
  card.querySelector('.c-actions').hidden = replay.on && !state.proc.has(f.id);
  card.querySelector('.spark-span').textContent = replay.on ? t('card.until', { time: fmtStamp(replay.t) }) : t('card.last60');
  const pts = replay.on ? (replay.series.get(f.id) ?? []) : state.series.get(f.id);
  const max = Math.max(1, ...pts.map(p => Math.max(p.down, p.up)));
  card.querySelector('.spark path.down').setAttribute('d', sparkPath(pts, 'down', 300, 44, max));
  card.querySelector('.spark path.up').setAttribute('d', sparkPath(pts, 'up', 300, 44, max));
}

function renderProc() {
  const card = $('card');
  const p = state.proc.get(state.selected);
  if (!p) return;
  card.querySelector('.c-path').textContent = p.path ?? t('card.noPath');
  card.querySelector('.c-pid').textContent = p.pid ? String(p.pid) : '—';
  card.querySelector('.c-sign').textContent = p.signature === 'signed' ? (p.signer ?? t('card.signed')) : p.signature === 'unsigned' ? t('card.unsigned') : p.path ? t('card.unverified') : '—';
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
  try { await navigator.clipboard.writeText(text); notify(t('copy.done')); }
  catch { notify(t('copy.failed'), true); }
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
    if (!replay.on && (!state.proc.has(f.id) || (f.pid != null && state.proc.get(f.id).pid !== f.pid))) source.send({ type: 'procInfo', id: f.id });
    if (replay.on) requestSeries(f.id);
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
    clearTimeout(cinema.fade);
    cinema.fade = setTimeout(() => { if (cinema.on) globe.flyToArc(id, { dist: 4.3, instant: true }); $('stage').classList.remove('fade'); }, 300);
  } else globe.flyToArc(id, { dist: 4.3 });
  const ct = cardTitle(f);
  const c = $('cine');
  c.style.setProperty('--c', colorFor(f.app, resolvedTheme()));
  c.style.setProperty('--cine-ms', `${cinema.ms}ms`);
  c.innerHTML = `<div class="c-app"><span class="sw" aria-hidden="true"></span>${h(f.appName)}</div>
    <div class="cine-title">${breakable(ct.title)}</div>
    <div class="cine-sub"><span>${h(ct.place)}${ct.sub ? `${h(t('list.sep'))}${h(ct.sub)}` : ''}</span><span>${num(f.down + f.up)}</span></div>
    <div class="cine-bar" aria-hidden="true"><i></i></div>`;
  c.hidden = false;
  clearTimeout(cinema.timer);
  cinema.timer = setTimeout(cineStep, cinema.ms);
}

function startCinema() {
  if (view !== globe) setView('globe');
  if (state.selected) view.select(null);
  cinema.order = state.flows.filter(f => f.kind === 'public' && f.lat != null && predicate(f) && globe.arcs.get(f.id) && !globe.arcs.get(f.id).local).sort((a, b) => b.down + b.up - (a.down + a.up)).slice(0, 8).map(f => f.id);
  if (!cinema.order.length) { notify(t('cine.none')); return; }
  cinema.on = true;
  cinema.i = 0;
  $('cineBtn').setAttribute('aria-pressed', 'true');
  cineStep();
}

function stopCinema() {
  if (!cinema.on) return;
  cinema.on = false;
  clearTimeout(cinema.timer);
  clearTimeout(cinema.fade);
  $('stage').classList.remove('fade');
  cinema.current = null;
  $('cine').hidden = true;
  $('cineBtn').setAttribute('aria-pressed', 'false');
  globe.fly = null;
  globe.select(state.selected, { silent: true });
}

$('cineBtn').addEventListener('click', e => { e.stopPropagation(); cinema.on ? stopCinema() : startCinema(); });
for (const type of ['pointerdown', 'wheel']) document.addEventListener(type, e => { if (cinema.on && !e.target.closest?.('#cineBtn')) stopCinema(); }, { capture: true, passive: true });

const replay = { on: false, t: 0, playing: false, speed: 60, timer: null, waiting: false, want: null, series: new Map(), seriesAt: 0 };
const tl = { from: 0, to: 0, bins: [], sel: null, source: 'local' };

function fmtStamp(ms, withSec = true) {
  return stampOf(ms, withSec);
}

function onHistoryState(hst) {
  const prev = state.history;
  state.history = hst ?? null;
  const has = !!hst && hst.first != null;
  $('timeline').hidden = !has;
  document.body.classList.toggle('has-timeline', has);
  $('recTag').hidden = !hst || hst.days <= 0 || hst.source !== 'local';
  if (hst) $('recTag').title = t('foot.recTitle', { days: hst.days });
  $('fileTag').hidden = hst?.source !== 'file';
  $('fileName').textContent = hst?.fileName ?? '';
  if ($('settings').open) renderHistorySettings();
  const switched = (prev?.source ?? 'local') !== (hst?.source ?? 'local');
  if (switched || !has) { tl.sel = null; if (replay.on) exitReplay(); }
  if (has) requestTimeline().then(() => { if (switched && hst.source === 'file') seek(tl.from); });
}

const tlWaiters = [];
function requestTimeline() {
  const h = state.history;
  if (!h) return Promise.resolve();
  if (h.first == null) {
    if (h.source === 'local' && h.days > 0) source.send({ type: 'history', action: 'timeline', from: Date.now() - 3600000, to: Date.now() + 10000, bins: 60 });
    return Promise.resolve();
  }
  const from = h.first;
  const end = h.source === 'local' ? Math.max(h.last + 10000, Date.now()) : h.last + 10000;
  const w = $('tlTrack').clientWidth || 600;
  const most = Math.max(60, Math.min(800, Math.floor(w / 2)));
  const size = Math.max(1, Math.ceil((end - from) / most / 10000)) * 10000;
  const bins = Math.max(1, Math.ceil((end - from) / size));
  source.send({ type: 'history', action: 'timeline', from, to: from + bins * size, bins });
  return new Promise(r => { tlWaiters.push(r); });
}
setInterval(() => { if (state.history?.source === 'local') requestTimeline(); }, 30000);

function drawTimeline() {
  const cv = $('tlCanvas');
  const w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(devicePixelRatio, 2);
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const css = getComputedStyle(document.documentElement);
  const accent = css.getPropertyValue('--accent').trim() || '#B4B0FF';
  const ink2 = css.getPropertyValue('--ink-2').trim() || '#A3A0D6';
  const span = tl.to - tl.from || 1;
  const x = t => (t - tl.from) / span * w;
  const max = Math.max(1, ...tl.bins.map(b => b.down + b.up));
  if (tl.sel) {
    ctx.fillStyle = accent; ctx.globalAlpha = 0.18;
    ctx.fillRect(x(tl.sel[0]), 0, Math.max(2, x(tl.sel[1]) - x(tl.sel[0])), h);
  }
  ctx.globalAlpha = 0.55; ctx.fillStyle = accent;
  ctx.beginPath(); ctx.moveTo(0, h - 12);
  const bw = w / Math.max(1, tl.bins.length);
  tl.bins.forEach((b, i) => { const y = h - 12 - Math.sqrt((b.down + b.up) / max) * (h - 16); ctx.lineTo(i * bw, y); ctx.lineTo((i + 1) * bw, y); });
  ctx.lineTo(w, h - 12); ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = ink2; ctx.fillRect(0, h - 12, w, 1);
  if (replay.on) {
    const cx = x(replay.t);
    ctx.fillStyle = css.getPropertyValue('--ink').trim() || '#fff';
    ctx.fillRect(cx - 1, 0, 2, h - 10);
    ctx.beginPath(); ctx.arc(cx, 4, 4, 0, Math.PI * 2); ctx.fill();
  }
  $('tlStart').textContent = tl.bins.length ? fmtStamp(tl.from, false) : '';
  $('tlEnd').textContent = tl.bins.length ? fmtStamp(Math.min(tl.to, Date.now()), false) : '';
  const track = $('tlTrack');
  track.setAttribute('aria-valuenow', String(Math.round(((replay.on ? replay.t : tl.to) - tl.from) / span * 100)));
  track.setAttribute('aria-valuetext', replay.on ? fmtStamp(replay.t) : t('tl.now'));
}
new ResizeObserver(() => drawTimeline()).observe($('tlTrack'));

function renderReplayUi() {
  $('replayTag').hidden = !replay.on;
  $('replayTime').textContent = replay.on ? fmtStamp(replay.t) : '';
  $('tlTime').textContent = replay.on ? fmtStamp(replay.t) : t('tl.now');
  $('tlNow').hidden = !replay.on;
  $('tlPlay').setAttribute('aria-pressed', String(replay.playing));
  $('tlPlay').setAttribute('aria-label', replay.playing ? t('tl.stop') : t('tl.play'));
  drawTimeline();
}

function seek(t) {
  if (!tl.to) return;
  replay.t = Math.max(tl.from, Math.min(tl.to - 1, t));
  if (!replay.on) {
    replay.on = true;
    stopCinema();
    if (state.paused) setPaused(false);
  }
  requestAt();
  renderReplayUi();
}

function requestAt() {
  if (replay.waiting) { replay.want = replay.t; return; }
  const t = Math.round(replay.t);
  replay.waiting = t;
  source.send({ type: 'history', action: 'at', t });
  clearTimeout(replay.waitTimer);
  replay.waitTimer = setTimeout(() => { if (replay.waiting === t) { replay.waiting = false; if (replay.want != null) { replay.want = null; requestAt(); } } }, 3000);
}

function requestSeries(id) {
  if (!replay.on || !id) return;
  replay.seriesAt = replay.t;
  source.send({ type: 'history', action: 'series', id, from: Math.round(replay.t - 600000), to: Math.round(replay.t + 10000) });
}

function onHistoryAt(msg) {
  if (msg.t !== replay.waiting) return;
  replay.waiting = false;
  clearTimeout(replay.waitTimer);
  if (!replay.on) return;
  applySnapshot({ flows: msg.flows, totals: msg.totals, at: new Date(msg.at).toISOString() });
  if (state.selected && (Math.abs(replay.t - replay.seriesAt) >= 10000 || !replay.series.has(state.selected))) requestSeries(state.selected);
  if (replay.want != null) { replay.want = null; requestAt(); }
}

function exitReplay() {
  if (!replay.on) return;
  setPlaying(false);
  replay.on = false;
  replay.waiting = false;
  replay.want = null;
  clearTimeout(replay.waitTimer);
  replay.series.clear();
  renderReplayUi();
  if (state.lastLive) applySnapshot(state.lastLive);
  if (state.selected) renderCard();
}

function setPlaying(p) {
  replay.playing = p;
  clearInterval(replay.timer);
  if (p) {
    if (!replay.on) seek(tl.to - 600000 * replay.speed / 60);
    replay.timer = setInterval(() => {
      const next = replay.t + replay.speed * 250;
      if (next >= tl.to - 10000) { replay.t = tl.to - 10000; setPlaying(false); requestAt(); renderReplayUi(); return; }
      replay.t = next;
      requestAt();
      renderReplayUi();
    }, 250);
  }
  renderReplayUi();
}

$('tlPlay').addEventListener('click', () => setPlaying(!replay.playing));
$('tlNow').addEventListener('click', exitReplay);
document.querySelectorAll('input[name=speed]').forEach(r => r.addEventListener('change', () => { replay.speed = +r.value; }));
$('fileClose').addEventListener('click', () => source.send({ type: 'history', action: 'close' }));

{
  const track = $('tlTrack');
  let drag = null;
  const tAt = e => { const r = track.getBoundingClientRect(); return tl.from + Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (tl.to - tl.from); };
  track.addEventListener('pointerdown', e => {
    if (!tl.to) return;
    track.setPointerCapture(e.pointerId);
    drag = { sel: e.shiftKey, t0: tAt(e) };
    if (drag.sel) { tl.sel = [drag.t0, drag.t0]; drawTimeline(); }
    else { setPlaying(false); seek(drag.t0); }
  });
  track.addEventListener('pointermove', e => {
    if (!drag) return;
    const t = tAt(e);
    if (drag.sel) { tl.sel = [Math.min(drag.t0, t), Math.max(drag.t0, t)]; drawTimeline(); }
    else seek(t);
  });
  track.addEventListener('pointerup', () => {
    if (drag?.sel && tl.sel && tl.sel[1] - tl.sel[0] < 10000) tl.sel = null;
    drag = null;
    drawTimeline();
  });
  track.addEventListener('keydown', e => {
    const step = (e.shiftKey ? 600000 : 60000);
    if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); seek((replay.on ? replay.t : tl.to) - step); }
    if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); if (replay.on) seek(replay.t + step); }
    if (e.key === 'End') { e.preventDefault(); exitReplay(); }
  });
}

function histRange(kind) {
  const h = state.history;
  if (!h || h.first == null) return null;
  const end = h.source === 'local' ? Date.now() : h.last + 10000;
  if (kind === 'hour') return [end - 3600000, end];
  if (kind === 'today') { const d = new Date(end); d.setHours(0, 0, 0, 0); return [d.getTime(), end]; }
  if (kind === 'sel') return tl.sel ? [Math.round(tl.sel[0]), Math.round(tl.sel[1])] : null;
  return [h.first, h.last + 10000];
}

$('tlMenu').addEventListener('click', () => {
  $('histRangeSel').disabled = !tl.sel;
  $('histRangeSel').closest('label').classList.toggle('off', !tl.sel);
  if (!tl.sel && $('histRangeSel').checked) document.querySelector('input[name=histRange][value=hour]').checked = true;
  $('histRangeNote').textContent = tl.sel ? t('hist.selRange', { from: fmtStamp(tl.sel[0], false), to: fmtStamp(tl.sel[1], false) }) : t('hist.selNote');
  $('histDlg').showModal();
});
$('histClose').addEventListener('click', () => $('histDlg').close());
$('histExport').addEventListener('click', () => {
  const kind = document.querySelector('input[name=histRange]:checked').value;
  const format = document.querySelector('input[name=histFormat]:checked').value;
  const r = histRange(kind);
  if (!r) return;
  source.send({ type: 'history', action: 'export', format, from: r[0], to: r[1] });
  $('histDlg').close();
});
$('histImport').addEventListener('click', () => { source.send({ type: 'history', action: 'import' }); $('histDlg').close(); });

function renderHistorySettings() {
  const h = state.history;
  const days = String(h?.days ?? 7);
  const r = document.querySelector(`input[name=histDays][value="${days}"]`);
  if (r) r.checked = true;
  const [n, u] = fmtBytes(h?.sizeBytes ?? 0);
  $('histSize').textContent = t('hist.size', { num: n, unit: u });
  clearConfirm();
}
let clearTimer = null;
function clearConfirm() {
  clearTimeout(clearTimer);
  $('histClear').textContent = t('hist.clear');
  $('histClear').classList.remove('primary');
  $('histClear').dataset.armed = '';
}
$('histClear').addEventListener('click', () => {
  const b = $('histClear');
  if (!b.dataset.armed) {
    b.dataset.armed = '1';
    b.textContent = t('hist.clearConfirm');
    b.classList.add('primary');
    clearTimer = setTimeout(clearConfirm, 5000);
    return;
  }
  clearConfirm();
  source.send({ type: 'history', action: 'clear' });
});
document.querySelectorAll('input[name=histDays]').forEach(r => r.addEventListener('change', () => source.send({ type: 'setHistory', days: +r.value })));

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

function originLabel() {
  if (!state.origin) return t('origin.none');
  const c = state.cities.find(x => x.id === state.origin.id);
  return c ? cityName(c) : state.origin.name;
}

function renderOriginButton() {
  $('originName').textContent = originLabel();
}

function renderCities(filter = '') {
  const q = normalizeSearch(filter);
  const list = state.cities.filter(c => !q || [c.name, c.nameEn, c.country, c.countryEn, c.region, c.regionEn, c.id].some(v => v && normalizeSearch(v).includes(q)));
  $('cityList').innerHTML = list.length
    ? list.map(c => `<li><button type="button" class="city" data-id="${h(c.id)}" aria-current="${state.origin?.id === c.id}">${h(cityName(c))}<small>${h(cityPlace(c))}</small></button></li>`).join('')
    : `<li class="city-empty">${h(t('origin.notFound'))}</li>`;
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
    case 'ready': return t('geo.ready', { date: g.updated ?? t('geo.noDate') });
    case 'downloading': return t('geo.downloading', { pct: Math.round((g.progress ?? 0) * 100) });
    case 'declined': return t('geo.declined');
    case 'error': return t('geo.error', { msg: g.message ?? t('geo.unknownCause') });
    default: return t('geo.missing');
  }
}

function renderGeo() {
  const g = state.geo;
  $('geoStatus').textContent = geoText(g);
  $('geoBtn').textContent = g?.status === 'ready' ? t('geo.update') : t('geo.yes');
  $('geoBtn').disabled = g?.status === 'downloading';
  const toast = $('toast');
  if (g?.status === 'downloading' || g?.status === 'error') {
    toast.hidden = false;
    toast.textContent = g.status === 'error' ? t('geo.toastError', { msg: g.message ?? '' }) : t('geo.toastProgress', { pct: Math.round((g.progress ?? 0) * 100) });
    toast.classList.toggle('err', g.status === 'error');
  } else toast.hidden = true;
}
$('geoBtn').addEventListener('click', () => source.send({ type: 'geo', action: 'download' }));

$('settingsBtn').addEventListener('click', () => {
  document.querySelector(`input[name=theme][value="${state.theme}"]`).checked = true;
  $('settingsOrigin').textContent = originLabel();
  document.querySelector(`input[name=language][value="${state.language}"]`).checked = true;
  renderGeo();
  renderHistorySettings();
  renderUpdate();
  $('settings').showModal();
});
$('settingsClose').addEventListener('click', () => $('settings').close());
document.querySelectorAll('input[name=language]').forEach(r => r.addEventListener('change', () => {
  state.language = r.value;
  source.send({ type: 'setLanguage', language: r.value });
}));
document.querySelectorAll('input[name=checkUpdates]').forEach(r => r.addEventListener('change', () => source.send({ type: 'setCheckUpdates', on: r.value === 'on' })));
$('updateCheck').addEventListener('click', () => source.send({ type: 'checkUpdate' }));
$('updateOpen').addEventListener('click', () => { if (state.update?.url) source.send({ type: 'openUrl', url: state.update.url }); });
$('updateDismiss').addEventListener('click', () => {
  if (!state.update?.version) return;
  state.skippedVersion = state.update.version;
  renderUpdate();
  source.send({ type: 'skipUpdate', version: state.update.version });
});

function updateText(u) {
  switch (u?.status) {
    case 'checking': return t('update.checking');
    case 'available': return t('update.available', { version: u.version });
    case 'latest': return t('update.latest', { version: state.version });
    case 'error': return t('update.error', { reason: u.reason ?? '' });
    default: return t('update.idle', { version: state.version });
  }
}

function renderUpdate() {
  const u = state.update;
  const available = u?.status === 'available' && !!u.version;
  $('updateTag').hidden = !available || u.version === state.skippedVersion;
  $('updateText').textContent = available ? t('update.available', { version: u.version }) : '';
  $('updateStatus').textContent = updateText(u);
  $('updateCheck').disabled = u?.status === 'checking';
  $('updateLinkRow').hidden = !available;
  if (available && u.url) $('updateLink').href = u.url;
  const r = document.querySelector(`input[name=checkUpdates][value="${state.checkUpdates === false ? 'off' : 'on'}"]`);
  if (r) r.checked = true;
}

function relocalize() {
  renderOriginButton();
  if ($('originDlg').open) renderCities($('citySearch').value);
  if ($('settings').open) { $('settingsOrigin').textContent = originLabel(); renderHistorySettings(); }
  renderGeo();
  renderUpdate();
  renderReplayUi();
  views.flow.relabel?.();
  if (state.history) $('recTag').title = t('foot.recTitle', { days: state.history.days });
  if (state.period.rows) state.period.rows = state.period.rows.map(localizeFlow);
  if (state.lastShown) applySnapshot(state.lastShown);
  else renderLegend();
  if (state.selected) renderCard();
}
onLangChange(relocalize);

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
    if (replay.on) { exitReplay(); return; }
    if (state.query) { state.query = ''; $('search').value = ''; $('searchBox').classList.remove('open'); applyFilter(); return; }
    if (state.filter) { setFilter(null); return; }
    return;
  }
  if (e.key === ' ' && !e.target.closest?.('button, a, [role=menuitem]')) { e.preventDefault(); if (replay.on) setPlaying(!replay.playing); else setPaused(!state.paused); return; }
  const step = e.shiftKey ? 15 : 5;
  const keys = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
  if (e.key.toLowerCase() === 'c' && !e.ctrlKey && !e.altKey && !e.metaKey) { cinema.on ? stopCinema() : startCinema(); return; }
  if (['1', '2', '3'].includes(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) { setView(['globe', 'map', 'flow'][+e.key - 1]); return; }
  if (keys[e.key] && view.rotateBy && (e.target === document.body || Object.values(STAGES).includes(e.target.id))) { e.preventDefault(); view.rotateBy(...keys[e.key]); }
});

function applySnapshot(msg) {
  state.lastShown = msg;
  state.flows = msg.flows.map(localizeFlow);
  state.now = Date.parse(msg.at ?? '') || Date.now();
  if (msg.origin && msg.origin.id !== state.origin?.id) { state.origin = msg.origin; each(v => v.setOrigin(msg.origin)); renderOriginButton(); }
  renderTotals(msg.totals);
  each(v => v.update(state.flows));
  applyFilter();
  renderLegend();
  if (state.selected) updateCard();
  $('empty').hidden = state.flows.length > 0 || !state.origin;
}

source.onMessage(msg => {
  if (msg.type === 'state') {
    state.version = msg.version || state.version;
    $('ver').textContent = `v${state.version}`;
    state.language = msg.language || state.language;
    state.checkUpdates = msg.checkUpdates !== false;
    state.skippedVersion = msg.skippedVersion ?? null;
    state.update = msg.update ?? null;
    if (msg.lang) setLang(msg.lang);
    if ($('settings').open) document.querySelector(`input[name=language][value="${state.language}"]`).checked = true;
    renderUpdate();
    if (msg.theme && msg.theme !== state.theme) { state.theme = msg.theme; applyTheme(); }
    state.cities = msg.cities || state.cities;
    renderOriginButton();
    if (msg.view && msg.view !== state.view) setView(msg.view, false);
    if (msg.appSort && msg.appSort !== state.appSort) setAppSort(msg.appSort, false);
    if (msg.earth && msg.earth !== state.earth) setEarth(msg.earth, false);
    if (msg.clouds && msg.clouds !== state.clouds) setClouds(msg.clouds, false);
    $('cloudNote').hidden = !msg.cloudNote;
    $('cloudNote').textContent = msg.cloudNote || '';
    state.geo = msg.geo;
    state.needsOrigin = msg.needsOrigin;
    renderGeo();
    onHistoryState(msg.history);
    if (msg.needsOrigin) openOrigin();
    else maybeAskGeo();
    renderLegend();
  } else if (msg.type === 'clouds') {
    state.cloudSrc = msg.src || null;
    globe.setClouds(state.clouds || 'bundled', state.cloudSrc);
  } else if (msg.type === 'snapshot') {
    state.series.push(Date.parse(msg.at ?? '') || Date.now(), msg.flows);
    state.lastLive = msg;
    if (replay.on) return;
    if (state.paused) { state.pending = msg; return; }
    applySnapshot(msg);
  } else if (msg.type === 'timeline') {
    if (state.history && state.history.first == null && msg.first != null && msg.source === state.history.source) {
      onHistoryState({ ...state.history, first: msg.first, last: msg.last });
      return;
    }
    tl.from = msg.from; tl.to = msg.to; tl.bins = msg.bins; tl.source = msg.source;
    drawTimeline();
    for (const w of tlWaiters.splice(0)) w();
  } else if (msg.type === 'historyAt') {
    onHistoryAt(msg);
  } else if (msg.type === 'totals') {
    if (msg.key !== state.period.key) return;
    state.period.rows = msg.flows.map(localizeFlow);
    if (state.side === 'rank') renderRank();
  } else if (msg.type === 'series') {
    replay.series.set(msg.id, msg.points);
    if (msg.id === state.selected) updateCard();
  } else if (msg.type === 'procInfo') {
    state.proc.set(msg.id, msg);
    if (msg.id === state.selected) renderProc();
  } else if (msg.type === 'saved') {
    if (msg.ok) notify(t('saved', { path: msg.path }), false, 5000);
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
window.__po = { globe, views, state, source, cinema, replay, tl, get view() { return view; } };
document.body.classList.add('ready');
