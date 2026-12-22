/**
 * Download public CT volumes into data/ (gitignored).
 *
 *   pnpm --filter @osdlabel/poc-volume fetch-data [name...]
 *
 * Names: see datasets.mjs. Default: wholebody highres. DICOM series are
 * converted to one int16 NIfTI file. A finished file is not downloaded again,
 * and an interrupted DICOM download resumes.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { DATASETS } from './datasets.mjs';
import { niftiHeader, parseDicomSlice, sliceHu } from './dicom-slice.mjs';
import { openNifti } from './nifti-source.mjs';

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const PARALLEL = 16;
const log = (...a) => console.log('[fetch-data]', ...a);
const mib = (n) => `${(n / 2 ** 20).toFixed(0)} MiB`;

async function retry(what, fn, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i === tries) throw new Error(`${what}: ${e.cause?.message ?? e.message}`, { cause: e });
      await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
    }
  }
}

/**
 * GET as a stream. node:https rather than fetch: Node 22's fetch can abort the
 * whole process (an undici assertion) when a server closes a slow download.
 */
function get(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, (res) => {
      if (res.statusCode === 200) return resolve(res);
      res.resume();
      reject(new Error(`HTTP ${res.statusCode}`));
    });
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error('no data for 60 s')));
  });
}

/** Download `url` to `file`; the final name appears only when complete. */
async function download(url, file, expectedBytes) {
  await retry(url, async () => {
    await pipeline(await get(url), fs.createWriteStream(`${file}.part`));
    const got = fs.statSync(`${file}.part`).size;
    if (got !== expectedBytes) throw new Error(`got ${got} bytes, expected ${expectedBytes}`);
    fs.renameSync(`${file}.part`, file);
  });
}

async function listSeries(bucket, prefix) {
  const objects = [];
  let token = '';
  do {
    const url = `${bucket}/?list-type=2&prefix=${encodeURIComponent(prefix)}${token && `&continuation-token=${encodeURIComponent(token)}`}`;
    const xml = await retry(url, async () => {
      const chunks = [];
      for await (const c of await get(url)) chunks.push(c);
      return Buffer.concat(chunks).toString('utf8');
    });
    for (const m of xml.matchAll(/<Key>([^<]+\.dcm)<\/Key>.*?<Size>(\d+)<\/Size>/gs)) {
      objects.push({ key: m[1], size: Number(m[2]) });
    }
    token = /<NextContinuationToken>([^<]+)</.exec(xml)?.[1] ?? '';
  } while (token);
  return objects;
}

async function fetchDicomSeries(d, out) {
  const dir = `${out}.dicom`;
  fs.mkdirSync(dir, { recursive: true });
  const objects = await listSeries(d.bucket, d.prefix);
  if (objects.length !== d.dims[2]) {
    throw new Error(`expected ${d.dims[2]} slices in the bucket, found ${objects.length}`);
  }
  log(`${objects.length} DICOM files, ${mib(objects.reduce((n, o) => n + o.size, 0))}`);
  const files = objects.map((o) => path.join(dir, path.basename(o.key)));
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < objects.length) {
      const i = next++;
      const { key, size } = objects[i];
      if (!fs.existsSync(files[i]) || fs.statSync(files[i]).size !== size) {
        await download(`${d.bucket}/${key}`, files[i], size);
      }
      if (++done % 100 === 0) log(`${done} / ${objects.length}`);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));

  // Order the slices by position, inferior to superior, and check the grid.
  const slices = files
    .map((file) => {
      const { columns, rows, orientation, position, pixelSpacing } = parseDicomSlice(
        fs.readFileSync(file),
      );
      return { file, columns, rows, orientation, position, pixelSpacing };
    })
    .sort((a, b) => a.position[2] - b.position[2]);
  const first = slices[0];
  const last = slices[slices.length - 1];
  const [nx, ny, nz] = d.dims;
  const sz = (last.position[2] - first.position[2]) / (nz - 1);
  slices.forEach((s, k) => {
    if (s.columns !== nx || s.rows !== ny) throw new Error(`slice ${k} is ${s.columns}x${s.rows}`);
    if ([1, 0, 0, 0, 1, 0].some((v, i) => Math.abs(v - s.orientation[i]) > 1e-3)) {
      throw new Error(`slice ${k} is not axial`);
    }
    if (Math.abs(s.position[2] - (first.position[2] + k * sz)) > sz * 0.05) {
      throw new Error(`uneven slice spacing at slice ${k}`);
    }
  });
  const spacing = [first.pixelSpacing[1], first.pixelSpacing[0], sz];
  const fd = fs.openSync(`${out}.part`, 'w');
  try {
    fs.writeSync(fd, niftiHeader(d.dims, spacing, first.position));
    for (const s of slices) {
      fs.writeSync(fd, new Uint8Array(sliceHu(parseDicomSlice(fs.readFileSync(s.file))).buffer));
    }
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(`${out}.part`, out);
  fs.rmSync(dir, { recursive: true });
}

async function sha256(file) {
  const h = createHash('sha256');
  await pipeline(fs.createReadStream(file), h);
  return h.digest('hex');
}

async function fetchDataset(name) {
  const d = DATASETS[name];
  if (!d) throw new Error(`unknown dataset "${name}"; known: ${Object.keys(DATASETS).join(', ')}`);
  const out = path.join(DATA, d.out);
  log(`${name}: ${d.title}, ${d.license}`);
  if (!fs.existsSync(out)) {
    if (d.kind === 'file') {
      log(mib(d.downloadBytes));
      await download(d.url, out, d.downloadBytes);
    } else {
      await fetchDicomSeries(d, out);
    }
  }
  const digest = await sha256(out);
  if (d.sha256 && digest !== d.sha256) {
    throw new Error(`${d.out} has sha256 ${digest}, expected ${d.sha256}; delete it and retry`);
  }
  const { header } = await openNifti(out);
  const dims = Object.values(header.dims);
  if (dims.join() !== d.dims.join()) throw new Error(`${d.out} is ${dims.join('x')}`);
  const { title, license, citation } = d;
  const url = d.url ?? `${d.bucket}/${d.prefix}`;
  fs.writeFileSync(
    `${out}.json`,
    `${JSON.stringify({ name, title, license, citation, url, sha256: digest }, null, 2)}\n`,
  );
  log(
    `ready: data/${d.out}  ${dims.join('x')}, spacing ${header.spacing.map((s) => s.toFixed(3)).join(' x ')} mm`,
  );
}

const names = process.argv.slice(2).filter((a) => a !== '--');
fs.mkdirSync(DATA, { recursive: true });
try {
  for (const name of names.length ? names : ['wholebody', 'highres']) await fetchDataset(name);
} catch (e) {
  console.error('[fetch-data] FAILED:', e.message);
  process.exit(1);
}
