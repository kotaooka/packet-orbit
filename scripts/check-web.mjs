import { createRequire } from "node:module";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";

const requireHere = createRequire(import.meta.url);
function loadPlaywright() {
  for (const name of ["playwright", "playwright-core"]) {
    try {
      return requireHere(name);
    } catch (e) {
      if (e.code !== "MODULE_NOT_FOUND") throw e;
    }
  }
  console.error("playwright or playwright-core is not installed: npm i -D playwright-core");
  process.exit(2);
}
const { chromium } = loadPlaywright();

const BUDGET = {
  total: [500, 1000],
  script: [200, 400],
  stylesheet: [60, 120],
  imageOne: [200, 400],
  imageAll: [600, 1200],
  fontFiles: [2, 4],
  fontBytes: [100, 200],
  cls: [0.05, 0.1],
  lcp: [2000, 4000],
};

function parseArgs(argv) {
  const opts = { target: null, out: "check-web-out", widths: [320, 375, 768, 1280], themes: ["light", "dark"], json: null, height: 800, scale: 1, fontBudget: true, scroll: true, settle: 10000, channel: process.env.PW_CHANNEL || "" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") opts.out = argv[++i];
    else if (a === "--widths") opts.widths = argv[++i].split(",").map(Number);
    else if (a === "--themes") opts.themes = argv[++i].split(",");
    else if (a === "--json") opts.json = argv[++i];
    else if (a === "--scale") opts.scale = Number(argv[++i]);
    else if (a === "--no-font-budget") opts.fontBudget = false;
    else if (a === "--settle") opts.settle = Number(argv[++i]);
    else if (a === "--no-scroll") opts.scroll = false;
    else if (a === "--channel") opts.channel = argv[++i];
    else if (!opts.target) opts.target = a;
  }
  if (!Number.isFinite(opts.settle) || opts.settle < 0) {
    console.error("--settle must be a number of milliseconds (0 or more)");
    process.exit(2);
  }
  if (!opts.target) {
    console.error("usage: node check-web.mjs <index.html | http://localhost:...> [--out dir] [--widths 320,375,768,1280] [--themes light,dark] [--json result.json] [--scale 2] [--no-font-budget] [--settle 10000] [--no-scroll] [--channel msedge]");
    process.exit(2);
  }
  if (!/^https?:\/\//.test(opts.target)) {
    const p = resolve(opts.target);
    if (!existsSync(p)) {
      console.error(`not found: ${p}`);
      process.exit(2);
    }
    opts.target = pathToFileURL(p).href;
  }
  return opts;
}

const results = [];
function add(level, check, context, detail) {
  results.push({ level, check, context, detail });
}
function grade(value, [warn, fail]) {
  if (value > fail) return "FAIL";
  if (value > warn) return "WARN";
  return "PASS";
}

const PERF_INIT = () => {
  window.__cw = { cls: 0, lcp: 0 };
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cw.cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((list) => {
      const entries = list.getEntries();
      if (entries.length) window.__cw.lcp = entries[entries.length - 1].startTime;
    }).observe({ type: "largest-contentful-paint", buffered: true });
  } catch {}
};

function pageChecks() {
  const out = { overflow: null, smallTargets: [], unnamed: [], unlabeled: [], noAlt: [], headings: [], lang: "", title: "", lowContrast: [] };
  const describe = (el) => {
    const id = el.id ? `#${el.id}` : "";
    const cls = el.classList.length ? `.${[...el.classList].slice(0, 2).join(".")}` : "";
    const text = (el.innerText || el.value || el.getAttribute("aria-label") || "").trim().slice(0, 24);
    return `${el.tagName.toLowerCase()}${id}${cls}${text ? ` "${text}"` : ""}`;
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
  };
  const doc = document.documentElement;
  out.overflow = doc.scrollWidth > window.innerWidth + 1 ? `${doc.scrollWidth}px > ${window.innerWidth}px` : null;
  out.lang = doc.getAttribute("lang") || "";
  out.title = document.title.trim();

  const interactive = [...document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=tab], [role=checkbox], [role=switch]")].filter(visible);
  const inText = (el) => {
    if (el.tagName !== "A") return false;
    const p = el.parentElement;
    if (!p) return false;
    const text = [...p.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join("");
    return text.length > 0;
  };
  const targetRect = (el) => {
    const r = el.getBoundingClientRect();
    if (el.tagName !== "INPUT" || !el.labels || !el.labels.length) return r;
    let { left, top, right, bottom } = r;
    for (const label of el.labels) {
      const l = label.getBoundingClientRect();
      if (!l.width || !l.height) continue;
      left = Math.min(left, l.left);
      top = Math.min(top, l.top);
      right = Math.max(right, l.right);
      bottom = Math.max(bottom, l.bottom);
    }
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  };
  const rects = interactive.map((el) => ({ el, r: targetRect(el) }));
  for (const { el, r } of rects) {
    if (inText(el)) continue;
    if (r.width < 44 || r.height < 44) {
      const near = rects.some((o) => o.el !== el && !o.el.contains(el) && !el.contains(o.el) && Math.max(o.r.left - r.right, r.left - o.r.right, o.r.top - r.bottom, r.top - o.r.bottom) < 8);
      out.smallTargets.push({ el: describe(el), size: `${Math.round(r.width)}x${Math.round(r.height)}`, crowded: near });
    }
  }

  const accName = (el) => {
    const label = el.getAttribute("aria-label") || el.getAttribute("title") || "";
    const by = el.getAttribute("aria-labelledby");
    const byText = by ? by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || "").join("") : "";
    const imgAlt = [...el.querySelectorAll("img[alt]")].map((i) => i.alt).join("");
    const svgTitle = [...el.querySelectorAll("svg title")].map((t) => t.textContent).join("");
    const childLabel = [...el.querySelectorAll("[aria-label]")].map((c) => c.getAttribute("aria-label")).join("");
    return (el.innerText || "").trim() + label + byText + imgAlt + svgTitle + childLabel;
  };
  for (const el of interactive) {
    const tag = el.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") {
      const type = (el.getAttribute("type") || "").toLowerCase();
      if (["submit", "button", "reset"].includes(type)) {
        if (!(el.value || el.getAttribute("aria-label"))) out.unnamed.push(describe(el));
        continue;
      }
      const has = (el.labels && el.labels.length) || el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.getAttribute("title");
      if (!has) out.unlabeled.push(describe(el));
    } else if (!accName(el).trim()) {
      out.unnamed.push(describe(el));
    }
  }
  for (const img of document.querySelectorAll("img")) if (!img.hasAttribute("alt")) out.noAlt.push(img.getAttribute("src") || "img");

  out.headings = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter(visible).map((h) => Number(h.tagName[1]));

  // rgb() 以外（oklch()・color-mix() の結果の color(srgb ...) など）は、1 点の canvas に塗って読み取る
  const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const parse = (c) => {
    const m = c.match(/^rgba?\(([^)]+)\)$/);
    if (m) {
      const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
    }
    if (!c || c === "transparent") return null;
    paint.clearRect(0, 0, 1, 1);
    paint.fillStyle = "rgba(0, 0, 0, 0)";
    paint.fillStyle = c;
    paint.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data;
    return { r, g, b, a: a / 255 };
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => {
      v /= 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const blend = (top, under) => ({
    r: top.r * top.a + under.r * (1 - top.a),
    g: top.g * top.a + under.g * (1 - top.a),
    b: top.b * top.a + under.b * (1 - top.a),
    a: 1,
  });
  const background = (el) => {
    const layers = [];
    for (let n = el; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.backgroundImage && s.backgroundImage !== "none") return null;
      const c = parse(s.backgroundColor);
      if (c && c.a > 0) {
        layers.push(c);
        if (c.a >= 1) break;
      }
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    if (getComputedStyle(document.documentElement).colorScheme.includes("dark") && !layers.some((l) => l.a >= 1)) base = { r: 18, g: 18, b: 18, a: 1 };
    return layers.reverse().reduce((acc, l) => blend(l, acc), base);
  };
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const t = walker.currentNode;
    if (!t.textContent.trim()) continue;
    const el = t.parentElement;
    if (!el || seen.has(el) || !visible(el)) continue;
    seen.add(el);
    const s = getComputedStyle(el);
    const fg = parse(s.color);
    const bg = background(el);
    if (!fg || !bg) continue;
    for (let n = el; n; n = n.parentElement) fg.a *= parseFloat(getComputedStyle(n).opacity);
    const fgc = fg.a < 1 ? blend(fg, bg) : fg;
    const [hi, lo] = [lum(fgc), lum(bg)].sort((x, y) => y - x);
    const ratio = (hi + 0.05) / (lo + 0.05);
    const size = parseFloat(s.fontSize);
    const bold = Number(s.fontWeight) >= 700;
    const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
    if (ratio < need) out.lowContrast.push({ el: describe(el), ratio: Math.round(ratio * 100) / 100, need });
  }
  return out;
}

async function focusCheck(page) {
  const missing = [];
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      const ring = (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || (s.boxShadow && s.boxShadow !== "none");
      const name = `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""} "${(el.innerText || el.value || el.getAttribute("aria-label") || "").trim().slice(0, 20)}"`;
      return { ring, name };
    });
    if (!info) break;
    if (!info.ring && !missing.includes(info.name)) missing.push(info.name);
  }
  return missing;
}

async function scrollThrough() {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const step = Math.max(200, Math.floor(innerHeight * 0.8));
  for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
    scrollTo({ top: y, behavior: "instant" });
    await pause(120);
  }
  scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
  await pause(300);
  scrollTo({ top: 0, behavior: "instant" });
  await pause(300);
}

async function settleAnimations(limit) {
  const deadline = Date.now() + limit;
  const finite = () => document.getAnimations().filter((a) => {
    if (a.playState !== "running" && a.playState !== "pending") return false;
    const end = a.effect?.getComputedTiming().endTime;
    return end !== undefined && Number.isFinite(end);
  });
  for (let pending = finite(); pending.length; pending = finite()) {
    const left = deadline - Date.now();
    if (left <= 0) return pending.length;
    await Promise.race([
      Promise.all(pending.map((a) => a.finished.catch(() => {}))),
      new Promise((r) => setTimeout(r, left)),
    ]);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }
  return 0;
}

async function run() {
  const opts = parseArgs(process.argv.slice(2));
  mkdirSync(opts.out, { recursive: true });
  const browser = await chromium.launch(opts.channel ? { channel: opts.channel } : {});
  const kib = (n) => Math.round(n / 1024);
  let first = true;
  for (const theme of opts.themes) {
    for (const width of opts.widths) {
      const ctx = `${width}px ${theme}`;
      const context = await browser.newContext({ viewport: { width, height: opts.height }, colorScheme: theme, deviceScaleFactor: opts.scale });
      const page = await context.newPage();
      await page.addInitScript(PERF_INIT);
      const errors = [];
      const failed = [];
      const responses = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("requestfailed", (r) => failed.push(`${r.url()} (${r.failure()?.errorText})`));
      page.on("response", (r) => {
        if (r.status() >= 400) failed.push(`${r.url()} (HTTP ${r.status()})`);
        responses.push(r);
      });
      await page.goto(opts.target, { waitUntil: "load" });
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.waitForTimeout(800);
      const perfAtLoad = await page.evaluate(() => ({ ...window.__cw }));
      if (opts.scroll) await page.evaluate(scrollThrough);
      const unsettled = opts.settle > 0 ? await page.evaluate(settleAnimations, opts.settle) : 0;
      if (unsettled) add("WARN", "動きが終わらない", ctx, `${opts.settle} ms 待っても終わらない有限のアニメーション ${unsettled} 個。その途中の状態で測った`);

      const r = await page.evaluate(pageChecks);
      await page.screenshot({ path: join(opts.out, `${width}-${theme}.png`), fullPage: true });
      add(r.overflow ? "FAIL" : "PASS", "横はみ出し", ctx, r.overflow || "");
      const crowded = r.smallTargets.filter((t) => t.crowded);
      const loose = r.smallTargets.filter((t) => !t.crowded);
      add(crowded.length ? "FAIL" : loose.length ? "WARN" : "PASS", "タップ領域 44px", ctx, r.smallTargets.slice(0, 8).map((t) => `${t.el} ${t.size}${t.crowded ? " 隣と8px未満" : ""}`).join(" / "));
      add(r.lowContrast.length ? "FAIL" : "PASS", "コントラスト", ctx, r.lowContrast.slice(0, 6).map((c) => `${c.el} ${c.ratio}<${c.need}`).join(" / "));

      if (first) {
        add(r.lang ? "PASS" : "FAIL", "html の lang", "", r.lang);
        add(r.title ? "PASS" : "FAIL", "title", "", r.title);
        add(r.unnamed.length ? "FAIL" : "PASS", "操作要素の名前", "", r.unnamed.slice(0, 8).join(" / "));
        add(r.unlabeled.length ? "FAIL" : "PASS", "入力欄のラベル", "", r.unlabeled.slice(0, 8).join(" / "));
        add(r.noAlt.length ? "FAIL" : "PASS", "画像の alt", "", r.noAlt.slice(0, 8).join(" / "));
        const skips = [];
        for (let i = 1; i < r.headings.length; i++) if (r.headings[i] > r.headings[i - 1] + 1) skips.push(`h${r.headings[i - 1]}→h${r.headings[i]}`);
        const noH1 = !r.headings.includes(1);
        add(skips.length || noH1 ? "WARN" : "PASS", "見出しの順番", "", [noH1 ? "h1 なし" : "", ...skips].filter(Boolean).join(" / "));
        const noRing = await focusCheck(page);
        add(noRing.length ? "WARN" : "PASS", "フォーカスの見え方", "", noRing.slice(0, 8).join(" / "));

        const sums = { total: 0, script: 0, stylesheet: 0, image: 0, font: 0 };
        let imageMax = 0;
        let fontFiles = 0;
        for (const res of responses) {
          let size = 0;
          try {
            const s = await res.request().sizes();
            size = s.responseBodySize + s.responseHeadersSize;
          } catch {}
          if (size <= 0) {
            try {
              size = (await res.body()).length;
            } catch {}
          }
          const type = res.request().resourceType();
          if (opts.fontBudget || type !== "font") sums.total += size;
          if (type in sums) sums[type] += size;
          if (type === "image") imageMax = Math.max(imageMax, size);
          if (type === "font") fontFiles++;
        }
        const perf = perfAtLoad;
        add(grade(kib(sums.total), BUDGET.total), opts.fontBudget ? "転送量の合計" : "転送量の合計（フォントを除く）", "", `${kib(sums.total)} KiB`);
        add(grade(kib(sums.script), BUDGET.script), "JavaScript", "", `${kib(sums.script)} KiB`);
        add(grade(kib(sums.stylesheet), BUDGET.stylesheet), "CSS", "", `${kib(sums.stylesheet)} KiB`);
        add(grade(kib(imageMax), BUDGET.imageOne), "画像 1 枚の最大", "", `${kib(imageMax)} KiB`);
        add(grade(kib(sums.image), BUDGET.imageAll), "画像の合計", "", `${kib(sums.image)} KiB`);
        if (opts.fontBudget) {
          add(grade(fontFiles, BUDGET.fontFiles), "フォントのファイル数", "", `${fontFiles}`);
          add(grade(kib(sums.font), BUDGET.fontBytes), "フォントの合計", "", `${kib(sums.font)} KiB`);
        } else {
          add("PASS", "フォント（基準の対象外）", "", `${fontFiles} ファイル / ${kib(sums.font)} KiB`);
        }
        add(grade(perf.cls, BUDGET.cls), "レイアウトのずれ (CLS)", "", perf.cls.toFixed(3));
        add(grade(perf.lcp, BUDGET.lcp), "最大要素の表示 (LCP)", "", `${Math.round(perf.lcp)} ms`);
        first = false;
      }
      add(errors.length ? "FAIL" : "PASS", "コンソールのエラー", ctx, errors.slice(0, 4).join(" / "));
      add(failed.length ? "FAIL" : "PASS", "読み込みの失敗", ctx, failed.slice(0, 4).join(" / "));
      await context.close();
    }
  }
  await browser.close();

  const order = { FAIL: 0, WARN: 1, PASS: 2 };
  results.sort((a, b) => order[a.level] - order[b.level]);
  for (const x of results) console.log(`${x.level.padEnd(4)}  ${x.check}${x.context ? ` [${x.context}]` : ""}${x.detail ? `  ${x.detail}` : ""}`);
  const count = (l) => results.filter((x) => x.level === l).length;
  console.log(`\nFAIL ${count("FAIL")} / WARN ${count("WARN")} / PASS ${count("PASS")}  screenshots: ${resolve(opts.out)}`);
  if (opts.json) writeFileSync(opts.json, JSON.stringify(results, null, 2));
  process.exit(count("FAIL") ? 1 : 0);
}

run().catch((e) => {
  console.error(e);
  process.exit(2);
});
