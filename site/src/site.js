import { Globe } from '../../web/src/globe.js';
import { DemoSource } from '../../web/src/demo.js';
import { colorFor } from '../../web/src/palette.js';
import { fmtRate, distanceKm, escapeHtml as h } from '../../web/src/format.js';
import { startStars } from '../../web/src/stars.js';

const $ = id => document.getElementById(id);
const mqDark = matchMedia('(prefers-color-scheme: dark)');
const mqMotion = matchMedia('(prefers-reduced-motion: reduce)');
const mqWide = matchMedia('(min-width: 720px)');
const theme = () => (mqDark.matches ? 'dark' : 'light');
const EN = document.documentElement.lang === 'en';
const T = EN
  ? { down: 'Down', up: 'Up', proto: 'Protocol', dist: 'Distance', port: n => `port ${n}`, close: 'Close', km: n => `${n.toLocaleString('en-US')} km` }
  : { down: '受信', up: '送信', proto: '方式', dist: '距離', port: n => `${n} 番`, close: '閉じる', km: n => `${n.toLocaleString('ja-JP')} km` };
const EN_NAMES = { '日本': 'Japan', 'アメリカ合衆国': 'United States', 'シンガポール': 'Singapore', 'ドイツ': 'Germany', 'オーストラリア': 'Australia', 'ベルギー': 'Belgium', 'アイルランド': 'Ireland', '同じネットワーク': 'Local network', 'Windows のサービス': 'Windows services' };
const tr = v => (EN && v != null ? EN_NAMES[v] ?? v : v);
const num = b => { const [n, u] = fmtRate(b); return `<b class="num">${n}</b><span class="unit">${u}</span>`; };

document.documentElement.dataset.theme = theme();
startStars(theme, () => mqMotion.matches);

const globe = new Globe($('globe'), { landUrl: new URL('./land.json', import.meta.url).href, theme: theme(), reducedMotion: mqMotion.matches, viewOffsetX: -0.2, interactive: mqWide.matches, zoom: false, earth: 'real', clouds: 'bundled', assetBase: new URL('./assets/earth/', import.meta.url).href });
const source = new DemoSource(mqMotion.matches ? 'static' : 'live', document.documentElement.dataset.version);
let flows = [];
let origin = null;
let selected = null;
let lastFlow = null;

mqDark.addEventListener('change', () => { document.documentElement.dataset.theme = theme(); globe.setTheme(theme()); if (selected) renderCard(); });
mqMotion.addEventListener('change', () => globe.setReducedMotion(mqMotion.matches));
mqWide.addEventListener('change', () => { globe.controls.enabled = mqWide.matches; });

source.onMessage(msg => {
  if (msg.type !== 'snapshot') return;
  flows = msg.flows;
  if (msg.origin && !origin) { origin = msg.origin; globe.setOrigin(origin); }
  globe.update(flows);
  $('sDown').innerHTML = num(msg.totals.down);
  $('sUp').innerHTML = num(msg.totals.up);
  $('sCount').textContent = String(msg.totals.count);
  if (selected) renderCard();
});
source.start();

function renderCard() {
  const f = flows.find(x => x.id === selected) || lastFlow;
  if (!f) return;
  const card = $('card');
  card.style.setProperty('--c', colorFor(f.app, theme()));
  const sub = [...new Set([f.city, f.region].filter(Boolean))].join(EN ? ', ' : '・');
  card.innerHTML = `
    <div class="c-app"><span class="sw" aria-hidden="true"></span>${h(tr(f.appName))}<small>${h(f.exe)}</small></div>
    <p class="c-title">${h(f.host || f.ip).replace(/([./-])/g, '$1<wbr>')}</p>
    <p class="c-place">${h(tr(f.country))}${sub ? `<span>${h(sub)}</span>` : ''}</p>
    <dl class="c-rates"><div><dt>${T.down}</dt><dd>${num(f.down)}</dd></div><div><dt>${T.up}</dt><dd>${num(f.up)}</dd></div></dl>
    <dl class="c-meta"><div><dt>${T.proto}</dt><dd>${h(f.protos.join(EN ? ', ' : '・'))}${EN ? ', ' : '　'}${h(T.port(f.ports.join(EN ? ', ' : '・')))}</dd></div><div><dt>${T.dist}</dt><dd>${f.lat != null && origin ? T.km(distanceKm(origin, f)) : '—'}</dd></div></dl>
    <button type="button" class="c-close">${T.close}</button>`;
  card.querySelector('.c-close').onclick = () => globe.select(null);
}

globe.on('select', f => {
  selected = f?.id ?? null;
  const card = $('card');
  if (f) { lastFlow = f; renderCard(); card.hidden = false; requestAnimationFrame(() => card.classList.add('open')); }
  else { card.classList.remove('open'); setTimeout(() => { if (!selected) card.hidden = true; }, 260); }
});

globe.onFrame(() => {
  const p = selected && !$('card').hidden ? globe.screenPos(selected) : null;
  const leader = $('leader');
  if (!p) { leader.classList.remove('on'); return; }
  const r = $('card').getBoundingClientRect();
  const x2 = p.x > r.left + r.width / 2 ? r.right : r.left;
  const y2 = Math.min(Math.max(p.y, r.top + 24), r.bottom - 24);
  const line = $('leaderLine');
  line.setAttribute('x1', p.x); line.setAttribute('y1', p.y); line.setAttribute('x2', x2); line.setAttribute('y2', y2);
  $('leaderDot').setAttribute('cx', p.x); $('leaderDot').setAttribute('cy', p.y);
  leader.classList.toggle('on', p.facing);
});

document.addEventListener('keydown', e => { if (e.key === 'Escape' && selected) globe.select(null); });

let cycle = null;
const STEPS = {
  color() {
    const apps = ['chrome', 'steam', 'discord', 'onedrive', 'spotify'];
    let i = 0;
    const show = () => { globe.setFilter(apps[i % apps.length]); paintChips(apps[i % apps.length]); i++; };
    show();
    if (!mqMotion.matches) cycle = setInterval(show, 1700);
  },
  volume() { globe.setFilter(null); paintChips(null); },
  detail() { globe.setFilter(null); paintChips(null); globe.select('discord.exe|66.22.231.40'); },
  none() { globe.setFilter(null); paintChips(null); if (selected) globe.select(null); },
};

function paintChips(app) {
  for (const c of document.querySelectorAll('.chip[data-app]')) {
    c.style.setProperty('--c', colorFor(c.dataset.app, theme()));
    c.classList.toggle('on', c.dataset.app === app);
  }
}
paintChips(null);

let current = 'none';
function activate(step) {
  if (step === current) return;
  clearInterval(cycle);
  if (current === 'detail' && step !== 'detail') globe.select(null);
  current = step;
  for (const s of document.querySelectorAll('.step')) s.classList.toggle('active', s.dataset.step === step);
  (STEPS[step] ?? STEPS.none)();
}

const inView = new Set();
const io = new IntersectionObserver(entries => {
  for (const e of entries) {
    if (e.isIntersecting) inView.add(e.target); else inView.delete(e.target);
  }
  const now = [...entries].reverse().find(e => e.isIntersecting)?.target ?? [...inView].at(-1);
  activate(now?.dataset.step ?? 'none');
}, { rootMargin: '-45% 0px -45% 0px' });
document.querySelectorAll('[data-step]').forEach(el => io.observe(el));

const fade = () => {
  const end = $('privacy').getBoundingClientRect().top;
  const k = Math.max(0, Math.min(1, end / innerHeight));
  let o = 0.15 + 0.85 * k;
  if (!mqWide.matches) {
    const clamp = v => Math.max(0, Math.min(1, v));
    const g = $('globe').getBoundingClientRect();
    const copy = document.querySelector('.hero-copy').getBoundingClientRect();
    const hero = document.querySelector('.hero').getBoundingClientRect();
    const over = clamp((g.bottom - copy.top - 60) / (innerHeight * 0.2));
    const stay = clamp((hero.bottom - g.top - innerHeight * 0.25) / (innerHeight * 0.2));
    o *= 1 - 0.8 * over * stay;
  }
  $('globe').style.opacity = String(o);
};
addEventListener('scroll', fade, { passive: true });
fade();

const reveal = new IntersectionObserver(entries => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); reveal.unobserve(e.target); }
}, { threshold: 0.15 });
document.querySelectorAll('.reveal').forEach(el => reveal.observe(el));

const video = $('demo');
new IntersectionObserver(([e]) => {
  if (!e.isIntersecting) { video.pause(); return; }
  if (!video.src) video.src = video.dataset.src;
  if (!mqMotion.matches) video.play().catch(() => {});
}, { rootMargin: '200px 0px' }).observe(video);
video.controls = mqMotion.matches;

const copyBtn = $('copyLink');
let copyTimer;
copyBtn.addEventListener('click', async () => {
  const url = document.querySelector('link[rel=canonical]').href;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: document.title, url }); } catch { }
    return;
  }
  let ok = true;
  try { await navigator.clipboard.writeText(url); } catch { ok = false; }
  $('copyStatus').textContent = ok ? copyBtn.dataset.done : copyBtn.dataset.fail;
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => { $('copyStatus').textContent = ''; }, 3000);
});

window.__site = { globe, source, activate };
document.body.classList.add('ready');
