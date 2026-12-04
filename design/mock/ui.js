// 3 案で共有する画面の骨組み（モックアップ用）
import { APPS, CONNS, ORIGIN, fmtRate } from './data.js';
import { createGlobe } from './globe.js';

export const theme = new URLSearchParams(location.search).get('theme') === 'light' ? 'light' : 'dark';
document.documentElement.dataset.theme = theme;

const num = (b, cls = '') => { const [n, u] = fmtRate(b); return `<b class="num ${cls}">${n}</b><span class="unit">${u}</span>`; };

export async function start(cfgFor) {
  const cfg = cfgFor(theme);
  const C = cfg.colors;
  document.body.insertAdjacentHTML('beforeend', `
    <div class="stage" id="stage"></div>
    <svg class="leader" id="leader"><line id="leaderLine"/><circle id="leaderDot" r="4"/></svg>
    <header class="bar">
      <h1 class="brand">packet-orbit</h1>
      <div class="totals">
        <span class="tot"><span class="lbl">受信</span>${'<span id="totDown"></span>'}</span>
        <span class="tot"><span class="lbl">送信</span><span id="totUp"></span></span>
        <span class="tot"><span class="lbl">接続</span><b class="num">${CONNS.length}</b></span>
      </div>
      <span class="origin">出発点　${ORIGIN.city}</span>
    </header>
    <aside class="legend panel" aria-label="アプリ">
      <h2>アプリ</h2>
      <ul id="appList"></ul>
      <p class="hint">アプリを押すとその通信だけを表示します。線を押すと詳細を表示します。</p>
    </aside>
    <section class="card panel" id="card" hidden></section>
    <footer class="foot"><span>v0.1.0</span><a href="#">GitHub</a></footer>
  `);
  const totals = () => {
    let d = 0, u = 0; CONNS.forEach(c => { d += c.down; u += c.up; });
    document.getElementById('totDown').innerHTML = num(d);
    document.getElementById('totUp').innerHTML = num(u);
  };
  const byApp = () => APPS.map(a => ({ ...a, rate: CONNS.filter(c => c.app === a.id).reduce((s, c) => s + c.down + c.up, 0), n: CONNS.filter(c => c.app === a.id).length }))
    .sort((x, y) => y.rate - x.rate);
  let filter = null;
  const list = document.getElementById('appList');
  function renderList() {
    const rows = byApp(); const max = rows[0].rate;
    list.innerHTML = rows.map(a => `
      <li><button class="app ${filter === a.id ? 'on' : ''} ${filter && filter !== a.id ? 'off' : ''}" data-app="${a.id}" aria-pressed="${filter === a.id}" style="--c:${C.apps[a.id]}">
        <span class="sw"></span>
        <span class="nm">${a.name}<small>${a.n} 件</small></span>
        <span class="rt">${num(a.rate)}</span>
        <span class="meter"><i style="width:${Math.max(3, Math.sqrt(a.rate / max) * 100)}%"></i></span>
      </button></li>`).join('');
  }
  list.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    filter = filter === b.dataset.app ? null : b.dataset.app;
    globe.setFilter(filter); renderList();
  });

  const card = document.getElementById('card');
  const line = document.getElementById('leaderLine'), dot = document.getElementById('leaderDot');
  let sel = -1;
  function showCard(c, i) {
    sel = i;
    if (!c) { card.classList.remove('open'); setTimeout(() => { if (sel < 0) card.hidden = true; }, 260); return; }
    const app = APPS.find(a => a.id === c.app);
    card.style.setProperty('--c', C.apps[c.app]);
    card.innerHTML = `
      <div class="c-app"><span class="sw"></span>${app.name}<small>${app.exe}</small></div>
      <p class="c-place">${c.country}<span>${c.city}</span></p>
      <p class="c-host">${c.host}</p>
      <dl class="c-rates"><div><dt>受信</dt><dd>${num(c.down)}</dd></div><div><dt>送信</dt><dd>${num(c.up)}</dd></div></dl>
      <dl class="c-meta"><div><dt>IP アドレス</dt><dd>${c.ip}</dd></div><div><dt>方式</dt><dd>${c.proto}　${c.port} 番</dd></div><div><dt>距離</dt><dd>${dist(c)} km</dd></div></dl>
      <button class="c-close" aria-label="閉じる">閉じる</button>`;
    card.hidden = false; requestAnimationFrame(() => card.classList.add('open'));
    card.querySelector('.c-close').onclick = () => globe.select(-1);
  }
  function dist(c) {
    const R = 6371, r = Math.PI / 180;
    const a = Math.sin((c.lat - ORIGIN.lat) * r / 2) ** 2 + Math.cos(ORIGIN.lat * r) * Math.cos(c.lat * r) * Math.sin((c.lon - ORIGIN.lon) * r / 2) ** 2;
    return Math.round(2 * R * Math.asin(Math.sqrt(a))).toLocaleString('ja-JP');
  }

  const globe = await createGlobe({
    ...cfg,
    container: document.getElementById('stage'),
    onSelect: showCard,
    onFrame: (t, g) => {
      if (sel >= 0 && !card.hidden) {
        const p = g.screenOf(g.arcs[sel].mid);
        const r = card.getBoundingClientRect();
        const x2 = p.x > r.left + r.width / 2 ? r.right : r.left;
        const y2 = Math.min(Math.max(p.y, r.top + 24), r.bottom - 24);
        line.setAttribute('x1', p.x); line.setAttribute('y1', p.y); line.setAttribute('x2', x2); line.setAttribute('y2', y2);
        dot.setAttribute('cx', p.x); dot.setAttribute('cy', p.y);
        document.getElementById('leader').classList.add('on');
      } else document.getElementById('leader').classList.remove('on');
      cfg.onFrame?.(t);
    },
  });

  // 数値のゆらぎ（実際は 1 秒ごとに更新される）
  const base = CONNS.map(c => [c.down, c.up]);
  setInterval(() => {
    CONNS.forEach((c, i) => { c.down = base[i][0] * (0.8 + Math.random() * 0.4); c.up = base[i][1] * (0.8 + Math.random() * 0.4); });
    totals(); renderList(); if (sel >= 0) { const rr = card.querySelector('.c-rates'); if (rr) rr.innerHTML = `<div><dt>受信</dt><dd>${num(CONNS[sel].down)}</dd></div><div><dt>送信</dt><dd>${num(CONNS[sel].up)}</dd></div>`; }
  }, 1000);
  totals(); renderList();
  document.body.classList.add('ready');
  return globe;
}
