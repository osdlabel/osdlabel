/* global window -- used inside page.evaluate callbacks, which run in the browser */
/**
 * Drawer bench driver: OSD's canvas drawer against its WebGL drawer on a real
 * slide, in headed Google Chrome. `--help` lists the options; README.md
 * explains the measurements.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { GPUS, gpuLaunch, isSoftware, matches } from './lib/gpu.mjs';
import { DEFAULT_SLIDE, dziPath } from './lib/slide.mjs';
import { summarizePhase } from './lib/stats.mjs';
import { renderSummary } from './lib/summary.mjs';

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(APP_DIR, '..', '..');
const DEFAULT_DZI = dziPath(DEFAULT_SLIDE.name);
const GESTURES = ['pan-fast', 'pan-slow', 'zoom', 'pan-deep', 'pan-magnified'];
const DRAWERS = ['canvas', 'webgl'];
const RUN_TIMEOUT_MS = 240_000;

const HELP = `Usage: pnpm --filter @osdlabel/bench-drawer bench [options]

  --gpu auto|nvidia|intel   GPU to ask for; the run stops if another one answers (auto)
  --uncapped                Lift the frame-rate cap
  --dpr <n>                 Device pixel ratio (1)
  --window <w>x<h>          Window size in CSS pixels (1600x900)
  --dzi <path|url>          Deep Zoom image (the slide that fetch-data made)
  --center <x>,<y>          Centre of the gestures, as fractions of the image (0.5,0.5)
  --cells <list>            Grid sizes (1,4,9)
  --overlay on|off|both     Annotation overlay (both)
  --gestures <list>         ${GESTURES.join(',')}
  --reps <n>                Repetitions (3)
  --duration <ms>           Length of each timed gesture (2000)
  --tile-cache <n>          OSD maxImageCacheCount per viewer (2000; OSD's default is 200)
  --out <dir>               Results folder (results/<time>)
  --probe                   Only report the GPU and the frame interval, then exit

  --chrome <path>           Browser binary, instead of the installed Google Chrome
  --chrome-arg=<flag>       Extra browser flag; repeatable
  --headless                No window. For smoke tests only
  --allow-software          Run without a hardware GPU. For smoke tests only
`;

const positive = (name, raw) => {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`--${name} expects a positive number: ${raw}`);
  return n;
};
const positiveInt = (name, raw) => {
  const n = positive(name, raw);
  if (!Number.isInteger(n)) throw new Error(`--${name} expects a whole number: ${raw}`);
  return n;
};
const oneOf = (name, raw, allowed) => {
  if (!allowed.includes(raw)) throw new Error(`--${name} expects one of ${allowed}: ${raw}`);
  return raw;
};
const list = (raw) => [...new Set(raw.split(',').map((s) => s.trim()))];

export function parseOptions(argv) {
  const { values: v } = parseArgs({
    // `pnpm run x -- --flag` passes the separator on.
    args: argv.filter((a) => a !== '--'),
    options: {
      gpu: { type: 'string', default: 'auto' },
      uncapped: { type: 'boolean', default: false },
      dpr: { type: 'string', default: '1' },
      window: { type: 'string', default: '1600x900' },
      dzi: { type: 'string', default: DEFAULT_DZI },
      center: { type: 'string', default: '0.5,0.5' },
      cells: { type: 'string', default: '1,4,9' },
      overlay: { type: 'string', default: 'both' },
      gestures: { type: 'string', default: GESTURES.join(',') },
      reps: { type: 'string', default: '3' },
      duration: { type: 'string', default: '2000' },
      'tile-cache': { type: 'string', default: '2000' },
      out: { type: 'string' },
      probe: { type: 'boolean', default: false },
      chrome: { type: 'string' },
      'chrome-arg': { type: 'string', multiple: true, default: [] },
      headless: { type: 'boolean', default: false },
      'allow-software': { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  });
  const window = /^(\d+)x(\d+)$/.exec(v.window);
  if (!window) throw new Error(`--window expects <width>x<height>: ${v.window}`);
  const center = v.center.split(',').map(Number);
  if (center.length !== 2 || !center.every((c) => c > 0 && c < 1)) {
    throw new Error(`--center expects two fractions between 0 and 1: ${v.center}`);
  }
  return {
    gpu: oneOf('gpu', v.gpu, GPUS),
    uncapped: v.uncapped,
    dpr: positive('dpr', v.dpr),
    window: [positiveInt('window', window[1]), positiveInt('window', window[2])],
    dzi: v.dzi,
    center,
    cells: list(v.cells).map((c) => positiveInt('cells', c)),
    overlays: { on: [true], off: [false], both: [true, false] }[
      oneOf('overlay', v.overlay, ['on', 'off', 'both'])
    ],
    gestures: list(v.gestures).map((g) => oneOf('gestures', g, GESTURES)),
    reps: positiveInt('reps', v.reps),
    durationMs: positiveInt('duration', v.duration),
    tileCache: positiveInt('tile-cache', v['tile-cache']),
    out: v.out ?? path.join(APP_DIR, 'results', new Date().toISOString().replace(/[:.]/g, '-')),
    probe: v.probe,
    chrome: v.chrome,
    chromeArgs: v['chrome-arg'],
    headless: v.headless,
    allowSoftware: v['allow-software'],
    help: v.help,
  };
}

/**
 * Every configuration once per repetition. The two drawers of a pair run back
 * to back, and which goes first alternates from pair to pair and from one
 * repetition to the next, so drift and order effects fall on both.
 */
export function buildPlan({ cells, overlays, reps }) {
  const plan = [];
  for (let rep = 0; rep < reps; rep++) {
    let pair = 0;
    for (const n of cells) {
      for (const overlay of overlays) {
        const order = (rep + pair++) % 2 === 0 ? DRAWERS : [...DRAWERS].reverse();
        for (const drawer of order) plan.push({ rep, cells: n, overlay, drawer });
      }
    }
  }
  return plan;
}

/** Where the page loads the image from, and the folder Vite must be allowed to serve. */
function resolveImage(dzi) {
  if (/^https?:/.test(dzi)) {
    return { url: dzi, crossOrigin: true, name: path.posix.basename(new URL(dzi).pathname) };
  }
  // pnpm runs scripts from the package folder; INIT_CWD is where the user typed.
  const file = path.resolve(process.env.INIT_CWD ?? process.cwd(), dzi);
  if (!fs.existsSync(file)) {
    throw new Error(
      `no image at ${file}\nRun "pnpm --filter @osdlabel/bench-drawer fetch-data", or pass --dzi.`,
    );
  }
  return {
    url: `/@fs${encodeURI(file)}`,
    crossOrigin: false,
    name: path.basename(file),
    dir: path.dirname(file),
  };
}

function startServer(imageDir) {
  return createServer({
    configFile: false,
    root: APP_DIR,
    logLevel: 'warn',
    // Listed so Vite never finds them mid-run and reloads the page.
    optimizeDeps: { entries: [], include: ['fabric', 'openseadragon'], noDiscovery: true },
    server: {
      host: '127.0.0.1',
      port: 0,
      hmr: false,
      // A slide is tens of thousands of files; do not watch them.
      watch: null,
      fs: { allow: [REPO_ROOT, ...(imageDir ? [imageDir] : [])] },
      // Cross-origin isolation gives performance.now() 5 µs steps, not 100 µs.
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
      },
    },
  }).then((server) => server.listen());
}

function launch(options) {
  const gpu = gpuLaunch(options.gpu);
  const args = [
    '--hide-scrollbars',
    // A covered or unfocused window must not be throttled.
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    ...(options.uncapped ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : []),
    ...(options.allowSoftware ? ['--enable-unsafe-swiftshader'] : []),
    ...gpu.args,
    ...options.chromeArgs,
  ];
  console.log(`browser flags: ${args.join(' ')}`);
  console.log(`GPU environment: ${JSON.stringify(gpu.env)}`);
  return chromium
    .launch({
      ...(options.chrome ? { executablePath: options.chrome } : { channel: 'chrome' }),
      headless: options.headless,
      args,
      env: { ...process.env, ...gpu.env },
    })
    .then((browser) => ({ browser, args, env: gpu.env }));
}

const withTimeout = (promise, ms) => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`no result after ${ms} ms`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
};

/** Open the page in a fresh browser context, call `use`, and close the context. */
async function withPage(browser, base, options, use) {
  const context = await browser.newContext({
    viewport: { width: options.window[0], height: options.window[1] },
    deviceScaleFactor: options.dpr,
  });
  try {
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    await page.goto(base);
    await page.waitForFunction(() => window.__drawerBench !== undefined);
    const result = await withTimeout(use(page), RUN_TIMEOUT_MS);
    if (pageErrors.length) throw new Error(`page error: ${pageErrors[0]}`);
    return result;
  } finally {
    await context.close();
  }
}

async function browserFacts(browser, base, options) {
  const probe = await withPage(browser, base, options, (page) =>
    page.evaluate(() => window.__drawerBench.probe()),
  );
  let gpuInfo = {};
  try {
    const session = await browser.newBrowserCDPSession();
    const { gpu } = await session.send('SystemInfo.getInfo');
    gpuInfo = { features: gpu.featureStatus, gpuDevices: gpu.devices };
    await session.detach();
  } catch (e) {
    console.warn(`could not read Chrome's GPU feature list: ${e.message}`);
  }
  return { version: browser.version(), ...probe, ...gpuInfo };
}

function gitHead() {
  try {
    return execFileSync('git', ['-C', REPO_ROOT, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

const round = (values) => values.map((x) => Math.round(x * 1000) / 1000);

async function main() {
  const options = parseOptions(process.argv.slice(2));
  if (options.help) {
    console.log(HELP);
    return 0;
  }
  const image = options.probe ? null : resolveImage(options.dzi);
  const server = await startServer(image?.dir);
  const base = `http://127.0.0.1:${server.httpServer.address().port}/`;
  let browser;
  try {
    const launched = await launch(options);
    browser = launched.browser;
    const facts = await browserFacts(browser, base, options);
    console.log(
      `${facts.version}: ${facts.renderer}\n` +
        `idle frame ${facts.idleFrameMs?.toFixed(2)} ms, device pixel ratio ${facts.devicePixelRatio}, ` +
        `2D canvas ${facts.features?.['2d_canvas'] ?? 'unknown'}`,
    );
    const software = isSoftware(facts.renderer);
    if (software && !options.allowSoftware) {
      console.error('No hardware WebGL, so the numbers would mean nothing. Stopping.');
      return 3;
    }
    if (!matches(options.gpu, facts.renderer)) {
      console.error(`Asked for ${options.gpu}, but Chrome is using the GPU above. Stopping.`);
      return 3;
    }
    if (options.uncapped && facts.idleFrameMs > 10) {
      console.error('The frame rate is still capped despite --uncapped. Stopping.');
      return 3;
    }
    if (options.probe) return 0;

    const plan = buildPlan(options);
    const meta = {
      startedAt: new Date().toISOString(),
      commit: gitHead(),
      software,
      host: {
        cpu: os.cpus()[0]?.model,
        threads: os.cpus().length,
        memoryGB: Math.round(os.totalmem() / 2 ** 30),
        kernel: os.release(),
        sessionType: process.env.XDG_SESSION_TYPE ?? null,
        loadAtStart: os.loadavg()[0],
      },
      browser: { ...facts, args: launched.args, env: launched.env },
      image: { name: image.name, size: null },
      options: {
        gpu: options.gpu,
        uncapped: options.uncapped,
        headless: options.headless,
        dpr: options.dpr,
        window: options.window,
        center: options.center,
        cells: options.cells,
        gestures: options.gestures,
        reps: options.reps,
        durationMs: options.durationMs,
        tileCache: options.tileCache,
      },
    };
    const runs = [];
    const raw = [];
    const errors = [];
    fs.mkdirSync(options.out, { recursive: true });
    const save = () => {
      const results = { meta, runs, errors };
      fs.writeFileSync(path.join(options.out, 'results.json'), JSON.stringify(results, null, 2));
      fs.writeFileSync(path.join(options.out, 'summary.md'), renderSummary(results));
    };

    const start = Date.now();
    for (const [i, config] of plan.entries()) {
      const label = `rep ${config.rep + 1}, ${config.cells} cells, overlay ${config.overlay ? 'on' : 'off'}, ${config.drawer}`;
      const runStart = Date.now();
      try {
        const result = await withPage(browser, base, options, async (page) => {
          const r = await page.evaluate((c) => window.__drawerBench.run(c), {
            ...config,
            dzi: image.url,
            crossOrigin: image.crossOrigin,
            durationMs: options.durationMs,
            gestures: options.gestures,
            tileCache: options.tileCache,
            center: options.center,
          });
          if (config.rep === 0) {
            const shot = `${config.cells}-${config.overlay ? 'overlay' : 'plain'}-${config.drawer}.png`;
            await page.screenshot({ path: path.join(options.out, shot) });
          }
          return r;
        });
        if (result.contextLost) throw new Error('a WebGL context was lost');
        if (result.drawerRenderer && result.drawerRenderer !== facts.renderer) {
          throw new Error(`the drawer used another GPU: ${result.drawerRenderer}`);
        }
        const { phases, ...rest } = result;
        const summaries = phases.map(summarizePhase);
        const empty = summaries.find((p) => !(p.tilesMean > 0));
        if (empty) throw new Error(`nothing was drawn during ${empty.gesture}`);
        // Each timed stretch starts with one frame that repeats a pose and draws
        // nothing; the cold zoom-in is up to four stretches.
        const stalled = summaries.find(
          (p) => p.drawsPerFrame * p.frames < (p.frames - 5) * config.cells,
        );
        if (stalled) throw new Error(`some cells stopped drawing during ${stalled.gesture}`);
        meta.image.size = result.image;
        runs.push({
          order: i,
          seconds: (Date.now() - runStart) / 1000,
          ...config,
          ...rest,
          phases: summaries,
        });
        raw.push({
          ...config,
          phases: phases.map((p) => ({
            gesture: p.gesture,
            cold: p.cold,
            intervals: round(p.intervals),
            draw: round(p.draw),
            overlay: round(p.overlay),
            tiles: p.tiles,
          })),
        });
      } catch (e) {
        errors.push({ label, message: e.message.split('\n')[0] });
        console.error(`FAILED ${label}: ${e.message}`);
      }
      save();
      const minutes = (Date.now() - start) / 60_000;
      const left = (minutes / (i + 1)) * (plan.length - i - 1);
      console.log(`[${i + 1}/${plan.length}] ${label} (about ${left.toFixed(0)} min left)`);
    }
    fs.writeFileSync(path.join(options.out, 'raw.json'), JSON.stringify(raw));
    console.log(`\n${fs.readFileSync(path.join(options.out, 'summary.md'), 'utf8')}`);
    console.log(`Results: ${options.out}`);
    return errors.length ? 1 : 0;
  } finally {
    await browser?.close();
    await server.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = await main();
  } catch (e) {
    console.error(e.message);
    process.exitCode = 2;
  }
}
