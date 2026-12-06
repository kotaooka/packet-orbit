import { mkdir, readFile, writeFile, copyFile, rm, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBundle, buildFonts, copyEarth, readVersion } from './build-web.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export async function buildSite(outDir = join(root, 'dist/site')) {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(join(outDir, 'assets'), { recursive: true });
  const version = await readVersion();
  await buildBundle('site/src/site.js', join(outDir, 'site.js'));
  await copyFile(join(root, 'node_modules/world-atlas/land-110m.json'), join(outDir, 'land.json'));
  await buildFonts(outDir, [['zen-kaku-gothic-new', [400, 700]], ['outfit', [500, 600]]]);
  await copyFile(join(root, 'site/site.css'), join(outDir, 'site.css'));
  await copyEarth(outDir, true);
  for (const f of await readdir(join(root, 'site/assets'))) await copyFile(join(root, 'site/assets', f), join(outDir, 'assets', f));
  for (const page of ['index.html', 'en/index.html', 'ja/index.html']) {
    const html = (await readFile(join(root, 'site', page), 'utf8')).replaceAll('__VERSION__', version);
    await mkdir(dirname(join(outDir, page)), { recursive: true });
    await writeFile(join(outDir, page), html);
  }
  await writeFile(join(outDir, '.nojekyll'), '');
  return outDir;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(`built ${await buildSite(process.argv[2] ? resolve(process.argv[2]) : undefined)}`);
}
