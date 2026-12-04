import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
const b = await chromium.launch({channel:'msedge'});
const p = await b.newPage({viewport:{width:688,height:420}, deviceScaleFactor:2});
await p.goto(pathToFileURL(process.cwd() + '/icon/preview.html').href); await p.waitForTimeout(500);
await p.screenshot({path:'icon/preview.png', fullPage:true}); await b.close();
