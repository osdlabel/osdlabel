/* global window, document -- referenced inside page.evaluate callbacks, which run in the browser */
/**
 * One-command volume PoC benchmark.
 *
 *   pnpm --filter @osdlabel/poc-volume bench [-- --quick] [-- --only bench,mpr,niivue]
 *
 * Starts the PoC's Vite dev server (cross-origin isolated), drives headless
 * Chromium through bench.html (reslice + label maps), mpr.html (four osdlabel
 * cells: scrolling, rotation, cross-view annotation) and niivue.html (an
 * embedded Niivue 3D cell beside osdlabel cells), samples per-process memory
 * between steps, writes results/<timestamp>.json and prints a summary.
 *
 * Flags:
 *   --quick              small volume (256x256x200) and fewer reps
 *   --volume <file>      a local int16 NIfTI (.nii / .nii.gz) instead of the
 *                        phantom; `pnpm fetch-data` downloads public ones
 *   --dims <NXxNYxNZ>    phantom size, e.g. 512x512x1600 (default 512x512x400)
 *   --only <list>        subset of: bench,mpr,solid,niivue,bundle
 *   --headed             run a visible browser (desktop reproduction)
 *   --chromium <path>    browser binary (default: $POC_CHROMIUM, then
 *                        /opt/pw-browsers/chromium if present, else
 *                        Playwright's own)
 *   --port <n>           first dev server port to try (default 5637)
 *   --out <file>         output path (default results/<timestamp>.json)
 *   --mpr-reps <n>       repetitions of every canvas-drawer MPR loop and sweep
 *                        cell, interleaved round by round (default 3; 1 with
 *                        --quick)
 *
 * A step that fails (out of memory, a texture limit, a crashed page) is logged,
 * recorded under `errors` in the JSON and skipped; the run then exits 1.
 *
 * The packages it imports must be built first (`pnpm exec turbo run build
 * --filter=@osdlabel/poc-volume^...`); `pnpm exec turbo run bench
 * --filter=@osdlabel/poc-volume` does that for you.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { findPidByMarker, sampleProcessMemory, MiB } from './proc-mem.mjs';
import { aggregateLoops, printSummary } from './summary.mjs';
import { crossViewCheck } from './cross-view-check.mjs';
import { bundleSizes } from './bundle-size.mjs';
import { niftiQuery, openNifti, parseDims, voxelServer } from './nifti-source.mjs';
import { solidCheck, solidDrawerMatrix } from './solid-check.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const flag = (f) => argv.includes(f);
const arg = (f, d) => {
  const i = argv.indexOf(f);
  return i === -1 ? d : argv[i + 1];
};

const quick = flag('--quick');
const only = new Set(String(arg('--only', 'bench,mpr,solid,niivue,bundle')).split(','));
const port = Number(arg('--port', '5637'));
const defaultChromium = fs.existsSync('/opt/pw-browsers/chromium')
  ? '/opt/pw-browsers/chromium'
  : undefined;
const executablePath = arg('--chromium', process.env.POC_CHROMIUM ?? defaultChromium);
const reps = quick ? 8 : 30;
const mprReps = Number(arg('--mpr-reps', quick ? '1' : '3'));

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outFile = path.resolve(arg('--out', path.join(APP, 'results', `${stamp}.json`)));

function gitSha() {
  try {
    return execFileSync('git', ['-C', APP, 'rev-parse', '--short', 'HEAD'], {
      encoding: 'utf8',
    }).trim();
  } catch {
    return null;
  }
}

const log = (...a) => console.log('[poc-volume]', ...a);

async function main() {
  const volumeFile = arg('--volume', null);
  const dimsArg = arg('--dims', null);
  if (volumeFile && dimsArg)
    throw new Error('--dims sizes the phantom; it cannot go with --volume');
  const nifti = volumeFile ? await openNifti(path.resolve(volumeFile)) : null;
  const dims =
    nifti?.header.dims ??
    (dimsArg
      ? parseDims(dimsArg)
      : quick
        ? { nx: 256, ny: 256, nz: 200 }
        : { nx: 512, ny: 512, nz: 400 });
  const spacing = nifti?.header.spacing ?? [0.7, 0.7, 1.25];
  const query = `?nx=${dims.nx}&ny=${dims.ny}&nz=${dims.nz}${nifti ? `&${niftiQuery(nifti)}` : ''}`;
  const bytes = dims.nx * dims.ny * dims.nz * 2;
  const volume = {
    source: nifti ? 'nifti' : 'phantom',
    dims: [dims.nx, dims.ny, dims.nz],
    spacing,
    bytes,
    ...(nifti
      ? {
          file: path.basename(nifti.file),
          fileBytes: nifti.fileBytes,
          header: nifti.header,
          dataset: nifti.dataset,
        }
      : {}),
  };
  log(`volume: ${volume.source} ${volume.dims.join('x')} int16, ${MiB(bytes)} MiB`);
  if (nifti && !nifti.header.axesAligned) {
    log('note: the file has no usable axial orientation; its axes are used as stored');
  }
  if (bytes > 200 * 2 ** 20) {
    // Multiples measured on the 200 MiB phantom: the label maps and the
    // sagittal copy in the renderer, Niivue plus the reslicer on the GPU.
    log(
      `peak need is roughly ${MiB(bytes * 4)} MiB of RAM and, for niivue, ${MiB(bytes * 8)} MiB of GPU memory`,
    );
  }
  // Large volumes take longer to synthesize or read in every page.
  const readyTimeout = Math.max(120000, bytes / 2000);
  // Other benchmarks may hold ports: take the first free one from --port up.
  let server = null;
  let usedPort = port;
  for (; usedPort < port + 40 && !server; usedPort++) {
    const s = await createServer({
      configFile: path.join(APP, 'vite.config.mjs'),
      plugins: nifti ? [voxelServer(nifti)] : [],
      server: { port: usedPort, strictPort: true, host: '127.0.0.1' },
    });
    try {
      await s.listen();
      server = s;
    } catch {
      await s.close();
    }
  }
  if (!server) throw new Error(`no free port in ${port}..${port + 39}`);
  const base = `http://localhost:${usedPort - 1}`;
  const browser = await chromium.launch({
    headless: !flag('--headed'),
    ...(executablePath ? { executablePath } : {}),
    args: [
      '--enable-unsafe-webgpu',
      '--ignore-gpu-blocklist',
      '--enable-precise-memory-info',
      '--js-flags=--expose-gc',
      // Unknown to Chromium (ignored); lets proc-mem find this browser's pid.
      `--poc-volume-run=${stamp}`,
    ],
  });
  const browserPid = findPidByMarker(`--poc-volume-run=${stamp}`);
  const mem = (label) => {
    const m = sampleProcessMemory(browserPid);
    if (!m) return { label, byType: null };
    const byType = Object.fromEntries(
      Object.entries(m).map(([k, v]) => [
        k,
        { count: v.count, rssMiB: MiB(v.rss), pssMiB: MiB(v.pss) },
      ]),
    );
    return { label, byType };
  };

  const result = {
    meta: {
      when: new Date().toISOString(),
      git: gitSha(),
      quick,
      dims,
      volume,
      reps,
      mprReps,
      chromium: browser.version(),
      executablePath: executablePath ?? 'playwright-default',
      headless: !flag('--headed'),
      host: {
        cpus: os.cpus().length,
        cpuModel: os.cpus()[0]?.model,
        totalMemGiB: Math.round(os.totalmem() / 2 ** 30),
      },
      note: 'GPU timings are SwiftShader (CPU-emulated) unless meta.gpu says otherwise.',
    },
    memory: [],
    errors: [],
  };
  // Run one step; a failure is recorded and gives undefined. A dead page ends
  // its whole section, which is itself a step.
  const step = async (name, fn) => {
    try {
      return await fn();
    } catch (e) {
      const message = String(e?.message ?? e)
        .split('\n')[0]
        .replace(/^page\.evaluate: (Error: )?/, '');
      if (!e?.recorded) {
        log(`FAILED ${name}: ${message}`);
        result.errors.push({ step: name, message });
      }
      if (/crash|has been closed/i.test(message)) {
        throw Object.assign(new Error(message), { recorded: true });
      }
      return undefined;
    }
  };
  const section = async (name, fn) => {
    await step(name, fn).catch(() => undefined);
    // A failed section leaves its page, and that page's volume, behind.
    for (const p of context.pages()) await p.close().catch(() => undefined);
  };

  const context = await browser.newContext({
    viewport: { width: 1100, height: 1100 },
    deviceScaleFactor: 1,
  });
  const open = async (page, file, extra = '') => {
    page.on('pageerror', (e) => log('pageerror', file, e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') log('console.error', file, m.text().slice(0, 300));
    });
    await page.goto(`${base}/${file}${query}${extra ? `&${extra}` : ''}`);
    const failed = await page.waitForFunction(
      () => {
        const d = document.documentElement.dataset;
        return d.ready === '1' ? { error: null } : d.error ? { error: d.error } : false;
      },
      null,
      { timeout: readyTimeout },
    );
    const { error } = await failed.jsonValue();
    if (error) throw new Error(error);
  };
  const call = (page, fn, ...args) => page.evaluate(([f, a]) => window.__poc[f](...a), [fn, args]);

  try {
    if (only.has('bench'))
      await section('bench', async () => {
        const page = await context.newPage();
        await open(page, 'bench.html');
        result.memory.push(mem('bench:start'));
        log('building volume', dims);
        result.build = await call(page, 'build');
        result.memory.push(mem('bench:volume-built'));
        log('cpu reslice');
        result.cpu = await step('bench cpu', () => call(page, 'cpu', reps));
        log('worker reslice');
        result.workers = await step('bench workers', () =>
          call(page, 'workers', quick ? [1, 2] : [1, 2, 4], reps),
        );
        result.gl = {};
        for (const fmt of ['r16i', 'r16f', 'r32f']) {
          log('webgl2', fmt);
          await step(`bench webgl2 ${fmt}`, async () => {
            const gl = await call(page, 'gl', fmt, reps);
            result.gl[fmt] = gl;
            result.memory.push(mem(`bench:gl-${fmt}-uploaded`));
            if (gl.upload.error) throw new Error(`volume upload: ${gl.upload.error}`);
          });
          await call(page, 'glDispose');
          await page.waitForTimeout(500);
          result.memory.push(mem(`bench:gl-${fmt}-disposed`));
        }
        log('label maps');
        result.labels = await step('bench labels', () =>
          call(page, 'labels', quick ? 10 : 20, 15, quick ? 8 : 24, quick ? 4 : 20),
        );
        result.memory.push(mem('bench:labels'));
        result.benchContexts = await call(page, 'contexts');
        await page.close();
      });
    if (only.has('mpr')) {
      result.mpr = [];
      const frames = quick ? 30 : 120;
      for (const drawer of ['canvas', 'webgl'])
        await section(`mpr ${drawer}`, async () => {
          const page = await context.newPage();
          log('mpr', drawer);
          await open(page, `mpr.html`, `drawer=${drawer}`);
          const setup = await call(page, 'setup');
          result.memory.push(mem(`mpr-${drawer}:setup`));
          const loops = [];
          const broken = new Set(); // loops that failed once are not retried
          const tryLoop = async (into, round, ...args) => {
            const name = `mpr ${drawer} ${args[0]} ${args[1]}`;
            if (broken.has(name)) return;
            const row = await step(name, () => call(page, 'loop', ...args));
            if (row) into.push({ round, ...row });
            else broken.add(name);
          };
          // The canvas drawer is the recommended path: every loop runs mprReps
          // times, round by round with the plan order rotated each round, so
          // fps is reported as a median and a range. The WebGL drawer is
          // SwiftShader-bound here and runs once.
          const plan =
            drawer === 'canvas'
              ? [
                  ['pan-zoom-axial', 'cpu'],
                  ['scroll-axial', 'cpu'],
                  ['scroll-coronal', 'cpu'],
                  ['scroll-sagittal', 'cpu'],
                  ['scroll-sagittal', 'cpu-transposed'],
                  ['crosshair', 'cpu'],
                  ['crosshair', 'cpu-transposed'],
                  ['rotate-oblique', 'cpu'],
                  ['rotate-oblique', 'workers'],
                  ['scroll-axial', 'workers'],
                  ['scroll-sagittal', 'workers'],
                  ['crosshair', 'workers'],
                  ['rotate-oblique', 'gl'],
                  ['scroll-axial', 'gl'],
                ]
              : [
                  ['pan-zoom-axial', 'cpu'],
                  ['scroll-axial', 'cpu'],
                  ['scroll-coronal', 'cpu'],
                  ['scroll-sagittal', 'cpu'],
                  ['crosshair', 'cpu'],
                  ['rotate-oblique', 'cpu'],
                  ['rotate-oblique', 'gl'],
                ];
          const rounds = drawer === 'canvas' ? mprReps : 1;
          for (let round = 0; round < rounds; round++) {
            const order = plan.map((_, i) => plan[(i + round * 5) % plan.length]);
            for (const [scenario, method] of order) {
              log(' loop', round, scenario, method);
              await tryLoop(loops, round, scenario, method, frames);
            }
          }
          // Annotation-count sweep (canvas drawer only: the WebGL drawer is
          // SwiftShader-bound). Extra axial polygons spread over the volume;
          // 'all' re-runs every provider in every cell each frame, 'changed'
          // memoises a cell's cross-view on (plane, annotations) so the
          // DecorationLayer can skip unchanged lines.
          const sweep = [];
          if (drawer === 'canvas') {
            const cellsOf = [
              ['scroll-axial', 'cpu', 'all'],
              ['scroll-axial', 'cpu', 'changed'],
              ['crosshair', 'cpu', 'all'],
              ['crosshair', 'cpu', 'changed'],
              ['crosshair', 'cpu-transposed', 'changed'],
            ];
            for (const extra of quick ? [0, 250] : [0, 100, 250, 500]) {
              const total = await call(page, 'setExtraAnnotations', extra);
              for (let round = 0; round < mprReps; round++) {
                const order = cellsOf.map((_, i) => cellsOf[(i + round * 2) % cellsOf.length]);
                for (const [scenario, method, mode] of order) {
                  log(' sweep', total, round, scenario, method, mode);
                  await tryLoop(sweep, round, scenario, method, frames, mode);
                }
              }
            }
            await call(page, 'setExtraAnnotations', 0);
          }
          result.memory.push(mem(`mpr-${drawer}:after-loops`));
          const crossView = await crossViewCheck(page, call, dims, spacing);
          if (drawer === 'canvas') {
            await page.screenshot({ path: path.join(path.dirname(outFile), `mpr-${stamp}.png`) });
          }
          result.mpr.push({
            drawer,
            setup,
            loops,
            sweep,
            loopSummary: aggregateLoops(loops),
            sweepSummary: aggregateLoops(sweep),
            crossView,
            contexts: await call(page, 'contexts'),
            glMemory: await call(page, 'glMemory'),
          });
          await page.close();
        });
    }
    if (only.has('solid'))
      await section('solid', async () => {
        const page = await context.newPage();
        log('solid ViewerCells');
        await open(page, 'solid.html');
        result.solid = await solidCheck(page, call, dims, spacing, quick ? 30 : 120);
        result.solid.glMemory = await call(page, 'glMemory');
        result.memory.push(mem('solid:after'));
        await page.close();
        log('solid drawer matrix');
        result.solidDrawers = await solidDrawerMatrix(
          context,
          open,
          call,
          quick ? [3, 8] : [3, 8, 16, 20],
          quick ? 30 : 60,
        );
        for (const r of result.solidDrawers.filter((x) => x.error)) {
          result.errors.push({ step: `solid ${r.osdDrawer} x${r.cells}`, message: r.error });
        }
        result.memory.push(mem('solid:drawer-matrix'));
      });
    if (only.has('niivue'))
      await section('niivue', async () => {
        const page = await context.newPage();
        log('niivue');
        await open(page, 'niivue.html');
        result.memory.push(mem('niivue:start'));
        const checkGl = (what, error) => {
          if (error) throw new Error(`${what}: ${error}`);
        };
        const n = (result.niivue = {});
        n.setup = await call(page, 'setup');
        result.memory.push(mem('niivue:setup'));
        checkGl('Niivue volume upload', n.setup.niivue.glError);
        log(' rotate');
        n.rotate = await call(page, 'rotate', quick ? 30 : 120);
        log(' shared labels');
        n.labels = await call(page, 'sharedLabels');
        result.memory.push(mem('niivue:labels'));
        checkGl('Niivue drawing upload', n.labels.glError);
        n.accuracy = await call(page, 'overlayAccuracy');
        if (n.accuracy.results.every((x) => x.redPixels === 0)) {
          log('note: Niivue drew no label pixels in 3D, so overlay accuracy is not measured');
        }
        await page.screenshot({ path: path.join(path.dirname(outFile), `niivue-${stamp}.png`) });
        log(' + shared WebGL2 reslicer (composed GPU bill)');
        n.composed = await call(page, 'addReslicer', 'r16f');
        result.memory.push(mem('niivue:+reslicer'));
        n.contexts = await call(page, 'contexts');
        n.glMemory = await call(page, 'glMemory');
        checkGl('reslicer beside Niivue', n.composed.upload.error);
        await page.close();
      });
  } finally {
    await context.close();
    await browser.close();
    await server.close();
  }

  if (only.has('bundle')) {
    log('bundle sizes');
    result.bundle = await bundleSizes(APP);
  }
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(result, null, 2));
  log('wrote', path.relative(process.cwd(), outFile));
  printSummary(result);
  if (result.errors.length > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
