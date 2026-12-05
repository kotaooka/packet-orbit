import { build } from 'esbuild';
import { mkdir, readFile, writeFile, copyFile, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FONTS = [['zen-kaku-gothic-new', [400, 500, 700]], ['outfit', [400, 500, 600]]];

export async function readVersion() {
  return (await readFile(join(root, 'VERSION'), 'utf8')).trim();
}

export async function buildFonts(outDir, fonts = FONTS) {
  const fontDir = join(outDir, 'fonts');
  await mkdir(fontDir, { recursive: true });
  let css = '';
  const files = new Set();
  for (const [pkg, weights] of fonts) {
    for (const w of weights) {
      const src = await readFile(join(root, 'node_modules/@fontsource', pkg, `${w}.css`), 'utf8');
      css += src
        .replace(/,\s*url\(\.\/files\/[^)]+\.woff\) format\('woff'\)/g, '')
        .replace(/url\(\.\/files\/([^)]+\.woff2)\)/g, (_, f) => { files.add(`${pkg}/${f}`); return `url(./fonts/${f})`; });
    }
  }
  for (const f of files) {
    const [pkg, name] = f.split('/');
    await copyFile(join(root, 'node_modules/@fontsource', pkg, 'files', name), join(fontDir, name));
  }
  await writeFile(join(outDir, 'fonts.css'), css);
  return files.size;
}

export async function buildBundle(entry, outFile, minify = true) {
  await build({ entryPoints: [join(root, entry)], bundle: true, format: 'esm', target: 'es2022', minify, outfile: outFile, legalComments: 'linked', logLevel: 'warning' });
}

const LICENSED = ['three', 'd3-geo', 'd3-array', 'internmap', 'topojson-client', 'world-atlas', 'd3-sankey', 'd3-shape', 'd3-path', 'd3-sankey/node_modules/d3-array', 'd3-sankey/node_modules/internmap', '@fontsource/zen-kaku-gothic-new', '@fontsource/outfit'];

export async function buildLicenses(outFile) {
  let text = '';
  for (const p of LICENSED) {
    const dir = join(root, 'node_modules', p);
    const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
    const body = (await readFile(join(dir, 'LICENSE'), 'utf8')).replace(/\r\n/g, '\n').trim();
    text += `${'='.repeat(72)}\n${pkg.name} ${pkg.version} (${pkg.license})\n${'='.repeat(72)}\n\n${body}\n\n`;
  }
  text += `${'='.repeat(72)}
Satellite imagery (wwwroot/assets/earth)
${'='.repeat(72)}

Blue Marble and Black Marble: NASA Earth Observatory.
VIIRS Corrected Reflectance: NASA EOSDIS Global Imagery Browse Services (GIBS).
NASA imagery is not copyrighted in the United States and may be used with credit to NASA.
`;
  await writeFile(outFile, text);
}

export async function copyEarth(outDir, small = false) {
  const dir = join(outDir, 'assets/earth');
  await mkdir(dir, { recursive: true });
  for (const f of ['day.jpg', 'night.jpg', 'clouds.jpg']) await copyFile(join(root, 'web/assets/earth', small ? 'small' : '', f), join(dir, f));
}

export async function buildWeb(outDir = join(root, 'dist/web')) {
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const version = await readVersion();
  await buildBundle('web/src/main.js', join(outDir, 'app.js'));
  await copyFile(join(root, 'node_modules/world-atlas/land-110m.json'), join(outDir, 'land.json'));
  await copyFile(join(root, 'node_modules/world-atlas/countries-110m.json'), join(outDir, 'countries.json'));
  await buildFonts(outDir);
  await copyEarth(outDir);
  await buildLicenses(join(outDir, 'licenses.txt'));
  await copyFile(join(root, 'web/app.css'), join(outDir, 'app.css'));
  const html = (await readFile(join(root, 'web/index.html'), 'utf8')).replaceAll('__VERSION__', version);
  await writeFile(join(outDir, 'index.html'), html);
  return outDir;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = await buildWeb(process.argv[2] ? resolve(process.argv[2]) : undefined);
  console.log(`built ${out}`);
}
