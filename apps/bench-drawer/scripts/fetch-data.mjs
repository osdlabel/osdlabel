/**
 * Make the bench's slide: download one from the OpenSlide test data and cut it
 * into a Deep Zoom pyramid with sharp, whose prebuilt binary needs no system
 * libraries. Run once. Everything lands in data/, which git ignores.
 *
 *   fetch-data                        CMU-1, the default slide
 *   fetch-data --slide <path>         another file of the OpenSlide test data
 *   fetch-data --from <file>          convert a slide you already have
 *   fetch-data --keep                 keep the downloaded original
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import sharp from 'sharp';

const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const HOST = 'https://openslide.cs.cmu.edu/download/openslide-testdata/';

const { values: options } = parseArgs({
  args: process.argv.slice(2).filter((a) => a !== '--'),
  options: {
    // Tiled, pyramidal, JPEG-compressed TIFF: a format sharp can read.
    slide: { type: 'string', default: 'Generic-TIFF/CMU-1.tiff' },
    from: { type: 'string' },
    keep: { type: 'boolean', default: false },
  },
});

/** The slide's entry in the test data's own index (licence, checksum), or null. */
async function lookUp(slide) {
  try {
    const response = await fetch(new URL('index.json', HOST));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return (await response.json())[slide] ?? null;
  } catch (e) {
    console.warn(`could not read the test data's index: ${e.message}`);
    return null;
  }
}

async function download(url, file, expectedSha256) {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`${url}: HTTP ${response.status}`);
  const total = Number(response.headers.get('content-length')) || null;
  const hash = createHash('sha256');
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
  const sha256 = hash.digest('hex');
  if (expectedSha256 && sha256 !== expectedSha256) {
    throw new Error(`checksum mismatch for ${url}: got ${sha256}, expected ${expectedSha256}`);
  }
  console.log(expectedSha256 ? 'checksum ok' : `checksum not checked (sha256 ${sha256})`);
  fs.renameSync(`${file}.part`, file);
}

async function main() {
  let source;
  if (options.from) {
    source = path.resolve(process.env.INIT_CWD ?? process.cwd(), options.from);
  } else {
    const entry = await lookUp(options.slide);
    const licence = entry?.license;
    if (licence && !/^CC0/i.test(licence)) {
      throw new Error(`${options.slide} is licensed ${licence}, not CC0; choose another slide`);
    }
    console.log(
      licence
        ? `${options.slide}: licence ${licence}, credit ${entry.credit ?? 'not stated'}`
        : `LICENCE NOT CONFIRMED for ${options.slide}: check it at ${HOST}`,
    );
    source = path.join(DATA_DIR, path.posix.basename(options.slide));
    fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(source)) {
      console.log(`downloading ${options.slide}`);
      await download(new URL(options.slide, HOST), source, entry?.sha256);
    }
  }

  const name = path.parse(source).name;
  const folder = path.join(DATA_DIR, name);
  const dzi = path.join(folder, `${name}.dzi`);
  if (fs.existsSync(dzi)) {
    console.log(`already converted: ${dzi}\nDelete ${folder} to convert it again.`);
    return;
  }
  // Built next to its final place and renamed, so a half-made pyramid is never used.
  const partial = `${folder}.part`;
  fs.rmSync(partial, { recursive: true, force: true });
  fs.mkdirSync(partial, { recursive: true });
  const image = sharp(source, { limitInputPixels: false, sequentialRead: true });
  const { width, height } = await image.metadata();
  console.log(`cutting ${width}x${height} into tiles; this takes a minute or two`);
  await image
    .jpeg({ quality: 85 })
    .tile({ size: 254, overlap: 1, layout: 'dz' })
    .toFile(path.join(partial, `${name}.dzi`));
  // sharp takes the name as a stem or as a file name, depending on its version.
  if (!fs.existsSync(path.join(partial, `${name}.dzi`))) {
    fs.renameSync(path.join(partial, `${name}.dzi.dzi`), path.join(partial, `${name}.dzi`));
    fs.renameSync(path.join(partial, `${name}.dzi_files`), path.join(partial, `${name}_files`));
  }
  fs.renameSync(partial, folder);
  if (!options.from && !options.keep) fs.rmSync(source);
  console.log(`done: ${dzi}`);
}

try {
  await main();
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
