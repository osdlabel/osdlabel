/**
 * Make the bench's slide: download one and cut it into a Deep Zoom pyramid with
 * sharp, whose prebuilt binary needs no system libraries. Run once. Everything
 * lands in data/, which git ignores.
 *
 *   fetch-data                        the default slide, from CAMELYON16
 *   fetch-data --slide <path>         a file of the OpenSlide test data instead,
 *                                     such as Generic-TIFF/CMU-1.tiff
 *   fetch-data --from <file>          convert a slide you already have
 *   fetch-data --keep                 keep the downloaded original
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { deletesSource, makeTempFolder, resolveUserPath, verifyFile } from './lib/files.mjs';
import { DATA_DIR, DEFAULT_SLIDE, dziPath, saysCC0 } from './lib/slide.mjs';

const OPENSLIDE = 'https://openslide.cs.cmu.edu/download/openslide-testdata/';

const { values: options } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    slide: { type: 'string' },
    from: { type: 'string' },
    keep: { type: 'boolean', default: false },
  },
});

/** The slide's entry in the OpenSlide test data's own index (licence, checksum), or null. */
async function lookUp(slide) {
  try {
    const response = await fetch(new URL('index.json', OPENSLIDE));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return (await response.json())[slide] ?? null;
  } catch (e) {
    console.warn(`could not read the test data's index: ${e.message}`);
    return null;
  }
}

/** Download `url` to `file`, which appears only when complete and matching `digest`. */
async function download(url, file, algorithm, digest) {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`${url}: HTTP ${response.status}`);
  const total = Number(response.headers.get('content-length')) || null;
  const hash = createHash(algorithm);
  let bytes = 0;
  let reported = 0;
  const meter = new Transform({
    transform(chunk, _encoding, done) {
      hash.update(chunk);
      bytes += chunk.length;
      if (bytes - reported >= 20e6) {
        reported = bytes;
        const mb = (n) => (n / 1e6).toFixed(0);
        console.log(`  ${mb(bytes)}${total ? ` of ${mb(total)}` : ''} MB`);
      }
      done(null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(response.body), meter, fs.createWriteStream(`${file}.part`));
  const got = hash.digest('hex');
  if (digest && got !== digest) {
    fs.rmSync(`${file}.part`);
    throw new Error(`checksum mismatch for ${url}: got ${got}, expected ${digest}`);
  }
  console.log(digest ? `${algorithm} ok` : `checksum not checked (${algorithm} ${got})`);
  fs.renameSync(`${file}.part`, file);
}

/** Download `url` unless `file` is already there; either way it must match `digest`. */
async function obtain(url, file, algorithm, digest) {
  if (!fs.existsSync(file)) {
    console.log(`downloading ${url}`);
    await download(url, file, algorithm, digest);
  } else if (digest) {
    console.log(`checking the ${algorithm} of ${file}`);
    await verifyFile(file, algorithm, digest);
  } else {
    console.log(`using ${file}; checksum not checked`);
  }
  return file;
}

/** The default slide. Stops unless the dataset's licence file still says CC0. */
async function fetchDefault() {
  const { name, url, md5, licenceUrl, credit } = DEFAULT_SLIDE;
  const response = await fetch(licenceUrl);
  if (!response.ok) throw new Error(`${licenceUrl}: HTTP ${response.status}`);
  if (!saysCC0(await response.text())) {
    throw new Error(`${licenceUrl} no longer says CC0; check it before using ${name}`);
  }
  console.log(`${name}: licence CC0, credit ${credit}`);
  return obtain(url, path.join(DATA_DIR, path.posix.basename(url)), 'md5', md5);
}

async function fetchOpenSlide(slide) {
  const entry = await lookUp(slide);
  const licence = entry?.license;
  if (licence && !/^CC0/i.test(licence)) {
    throw new Error(`${slide} is licensed ${licence}, not CC0; choose another slide`);
  }
  console.log(
    licence
      ? `${slide}: licence ${licence}, credit ${entry.credit ?? 'not stated'}`
      : `LICENCE NOT CONFIRMED for ${slide}: check it at ${OPENSLIDE}`,
  );
  const file = path.join(DATA_DIR, path.posix.basename(slide));
  return obtain(new URL(slide, OPENSLIDE), file, 'sha256', entry?.sha256);
}

async function main() {
  if (!options.from && !options.slide && fs.existsSync(dziPath(DEFAULT_SLIDE.name))) {
    console.log(`already converted: ${dziPath(DEFAULT_SLIDE.name)}`);
    return;
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  let source;
  if (options.from) {
    source = resolveUserPath(options.from);
  } else {
    source = await (options.slide ? fetchOpenSlide(options.slide) : fetchDefault());
  }

  const name = path.parse(source).name;
  const folder = path.join(DATA_DIR, name);
  const dzi = dziPath(name);
  if (fs.existsSync(dzi)) {
    console.log(`already converted: ${dzi}\nDelete ${folder} to convert it again.`);
    return;
  }
  // Built next to its final place and renamed, so a half-made pyramid is never used.
  const partial = makeTempFolder(folder);
  try {
    await convert(source, name, partial);
    fs.renameSync(partial, folder);
  } catch (e) {
    fs.rmSync(partial, { recursive: true, force: true });
    throw e;
  }
  if (deletesSource(options)) fs.rmSync(source);
  console.log(`done: ${dzi}`);
}

/** Cut `source` into `<name>.dzi` and its tiles, inside `folder`. */
async function convert(source, name, folder) {
  const image = sharp(source, { limitInputPixels: false, sequentialRead: true });
  const { width, height } = await image.metadata();
  console.log(`cutting ${width}x${height} into tiles; this takes a minute or two`);
  await image
    .jpeg({ quality: 85 })
    .tile({ size: 254, overlap: 1, layout: 'dz' })
    .toFile(path.join(folder, `${name}.dzi`));
  // sharp takes the name as a stem or as a file name, depending on its version.
  if (!fs.existsSync(path.join(folder, `${name}.dzi`))) {
    fs.renameSync(path.join(folder, `${name}.dzi.dzi`), path.join(folder, `${name}.dzi`));
    fs.renameSync(path.join(folder, `${name}.dzi_files`), path.join(folder, `${name}_files`));
  }
}

try {
  await main();
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
