// デザイン案のスクリーンショットと録画を撮る
// 使い方: node shoot.mjs [a-radar b-orbit c-chart] [--video]
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const video = args.includes('--video');
const pages = args.filter(a => !a.startsWith('--'));
const names = pages.length ? pages : ['a-radar', 'b-orbit', 'c-chart'];
const out = join(import.meta.dirname, 'shots'); mkdirSync(out, { recursive: true });
const PORT = 8731;
const srv = spawn('python', ['-m', 'http.server', String(PORT), '-d', join(import.meta.dirname, 'mock')], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 900));

const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  for (const name of names) {
    for (const theme of ['dark', 'light']) {
      const vdir = join(out, 'tmpvid');
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, ...(video && theme === 'dark' ? { recordVideo: { dir: vdir, size: { width: 1280, height: 800 } } } : {}) });
      const page = await ctx.newPage();
      const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
      await page.goto(`http://localhost:${PORT}/${name}.html?theme=${theme}`);
      await page.waitForFunction(() => window.__po?.ready && document.fonts.status === 'loaded', null, { timeout: 60000 });
      await page.waitForTimeout(1500);
      await page.screenshot({ path: join(out, `${name}-${theme}-overview.png`) });
      // 弧をクリックして詳細カードを開く（ダミーデータの 3 番目：オレゴン州）
      const p = await page.evaluate(() => window.__po.screenOf(2));
      if (video && theme === 'dark') {
        await page.mouse.move(520, 420); await page.mouse.down();
        for (let i = 0; i < 30; i++) { await page.mouse.move(520 + i * 4, 420 + Math.sin(i / 5) * 6); await page.waitForTimeout(16); }
        await page.mouse.up(); await page.waitForTimeout(1200);
        for (let i = 0; i < 30; i++) { await page.mouse.move(640 - i * 4, 420); await page.waitForTimeout(16); }
        await page.waitForTimeout(400);
        await page.click('.app[data-app="discord"]'); await page.waitForTimeout(1400);
        await page.click('.app[data-app="discord"]'); await page.waitForTimeout(800);
      }
      const q = await page.evaluate(() => window.__po.screenOf(2));
      await page.mouse.click(q.x, q.y); await page.waitForTimeout(1500);
      const opened = await page.evaluate(() => !document.getElementById('card').hidden);
      if (!opened) { await page.evaluate(() => window.__po.select(2)); await page.waitForTimeout(800); }
      await page.screenshot({ path: join(out, `${name}-${theme}-detail.png`) });
      if (video && theme === 'dark') await page.waitForTimeout(2000);
      console.log(name, theme, opened ? 'click-ok' : 'click-missed(select used)', errs.length ? 'ERR ' + errs.join(' | ') : 'no errors', JSON.stringify(p));
      await ctx.close();
      if (video && theme === 'dark') {
        const f = readdirSync(vdir)[0]; renameSync(join(vdir, f), join(out, `${name}-demo.webm`)); rmSync(vdir, { recursive: true });
      }
    }
  }
} finally { await browser.close(); srv.kill(); }
