// Downloads the Poly Haven assets listed in assets.json, shrinks them for the web, and writes
// them to public/assets together with CREDITS.md. Run `npm install && npm run fetch` here.
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const cache = path.join(root, '.cache/polyhaven');
const out = path.join(root, 'public/assets');
const API = 'https://api.polyhaven.com';
// Poly Haven asks API clients to identify themselves.
const headers = {
  'User-Agent': 'ebb-and-toll-asset-tools/1.0 (+https://github.com/noah-f410/lantern-bay-lab)',
};

const manifest = JSON.parse(await readFile(path.join(here, 'assets.json'), 'utf8'));
const credits = [];

async function getJson(route) {
  const response = await fetch(`${API}${route}`, { headers });
  if (!response.ok) throw new Error(`${route}: HTTP ${response.status}`);
  return response.json();
}

async function download(url, file) {
  const cached = await stat(file).catch(() => null);
  if (cached?.size) return file;
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, Buffer.from(await response.arrayBuffer()));
  return file;
}

async function credit(slug, kind) {
  const info = await getJson(`/info/${slug}`);
  credits.push({ slug, kind, name: info.name, authors: Object.keys(info.authors ?? {}) });
}

const kb = async (file) => `${Math.round((await stat(file)).size / 1024)} KB`;

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
});

for (const [slug, { ratio = 1, size = 1024 }] of Object.entries(manifest.models)) {
  const files = await getJson(`/files/${slug}`);
  const source = files.gltf['1k'].gltf;
  const folder = path.join(cache, slug);
  const gltf = await download(source.url, path.join(folder, path.basename(source.url)));
  await Promise.all(
    Object.entries(source.include).map(([name, file]) => download(file.url, path.join(folder, name))),
  );
  const document = await io.read(gltf);
  await document.transform(
    dedup(),
    weld(),
    ...(ratio < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.004 })] : []),
    prune(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 84, resize: [size, size] }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  const target = path.join(out, 'models', `${slug}.glb`);
  await mkdir(path.dirname(target), { recursive: true });
  await io.write(target, document);
  await credit(slug, 'Model');
  console.log(`model    ${slug} ${await kb(target)}`);
}

const MAPS = { color: ['Diffuse', 82], normal: ['nor_gl', 90], arm: ['arm', 82] };
for (const [slug, { maps, size = 1024 }] of Object.entries(manifest.textures)) {
  const files = await getJson(`/files/${slug}`);
  for (const map of maps) {
    const [key, quality] = MAPS[map];
    const url = files[key]?.['1k']?.jpg?.url;
    if (!url) throw new Error(`${slug} has no ${key} map`);
    const source = await download(url, path.join(cache, slug, path.basename(url)));
    const target = path.join(out, 'textures', slug, `${map}.webp`);
    await mkdir(path.dirname(target), { recursive: true });
    await sharp(source).resize(size, size).webp({ quality }).toFile(target);
    console.log(`texture  ${slug}/${map} ${await kb(target)}`);
  }
  await credit(slug, 'Material');
}

for (const [name, { slug, resolution }] of Object.entries(manifest.skies)) {
  const files = await getJson(`/files/${slug}`);
  const target = path.join(out, 'sky', `${name}.hdr`);
  await mkdir(path.dirname(target), { recursive: true });
  const source = await download(files.hdri[resolution].hdr.url, path.join(cache, slug, `${resolution}.hdr`));
  await writeFile(target, await readFile(source));
  await credit(slug, 'Sky');
  console.log(`sky      ${name} ${await kb(target)}`);
}

const rows = credits.map(
  ({ slug, kind, name, authors }) =>
    `| [${name}](https://polyhaven.com/a/${slug}) | ${kind} | ${authors.join(', ')} |`,
);
await writeFile(
  path.join(root, 'CREDITS.md'),
  [
    '# Credits',
    '',
    'The scanned models, materials and skies come from [Poly Haven](https://polyhaven.com) and are',
    'released under [CC0](https://polyhaven.com/license). Thank you to the artists.',
    '',
    '| Asset | Type | Artist |',
    '| --- | --- | --- |',
    ...rows,
    '',
    'The keepers, the creatures, their animation, the music and the sound effects are original to',
    'this game and are generated in code. The typefaces are IM Fell Double Pica SC and Alegreya Sans,',
    'both under the SIL Open Font License.',
    '',
    'This file is written by `tools/assets/fetch.mjs`.',
    '',
  ].join('\n'),
);
