import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
const srv = spawn('python', ['-m','http.server','8733','-d','mock'], {stdio:'ignore'});
await new Promise(r=>setTimeout(r,800));
const b = await chromium.launch({channel:'msedge'});
for (const d of ['a','b','c']) {
  const p = await b.newPage({viewport:{width:1200,height:520}});
  await p.goto(`http://localhost:8733/fonts.html?d=${d}`); await p.evaluate(async () => { await Promise.all(['700 34px "Shippori Mincho B1"','600 34px "Zen Kaku Gothic New"','400 15px "Zen Maru Gothic"','700 34px "M PLUS 2"','700 34px "BIZ UDPGothic"'].map(f => document.fonts.load(f, 'アメリカオレゴン州通信'))); await document.fonts.ready; }); await p.waitForTimeout(2500);
  await p.screenshot({path:`shots/fonts-${d}.png`, fullPage:true}); await p.close();
}
const p = await b.newPage({viewport:{width:1048,height:500}, deviceScaleFactor: 2});
await p.goto('http://localhost:8733/icons.html'); await p.waitForTimeout(1200);
await p.screenshot({path:'shots/icons.png', fullPage:true});
await b.close(); srv.kill();
