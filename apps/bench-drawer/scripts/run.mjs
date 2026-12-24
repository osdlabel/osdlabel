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
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { resolveUserPath } from './lib/files.mjs';
import { GPUS, gpuLaunch, refusal, softwareParts } from './lib/gpu.mjs';
import { DEFAULT_SLIDE, dziPath } from './lib/slide.mjs';
import { summarizePhase } from './lib/stats.mjs';
import { renderSummary } from './lib/summary.mjs';

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = path.resolve(APP_DIR, '..', '..');
const DEFAULT_DZI = dziPath(DEFAULT_SLIDE.name);
const GESTURES = ['pan-fast', 'pan-slow', 'zoom', 'pan-deep', 'pan-magnified'];
const DRAWERS = ['canvas', 'webgl'];
const CACHING = ['library', 'on', 'off'];

const HELP = `Usage: pnpm --filter @osdlabel/bench-drawer bench [options]

  --gpu auto|nvidia|intel   GPU to ask for; the run stops if another one answers (auto)
  --uncapped                Lift the frame-rate cap
  --dpr <n>                 Device pixel ratio (1)
  --window <w>x<h>          Window size in CSS pixels (1600x900)
  --dzi <path|url>          Deep Zoom image (the slide that fetch-data made)
  --center <x>,<y>          Centre of the gestures, as fractions of the image (0.5,0.5)
  --cells <list>            Grid sizes (1,4,9)
  --overlay on|off|both     Annotation overlay (both)
  --drawers <list>          ${DRAWERS.join(',')}
  --annotations <list>      Annotations per cell: rectangles, polygons and points (a fixed set of 6)
  --polygon-points <list>   Points in each polygon of --annotations (20)
  --object-caching <list>   Fabric's per-object cache: ${CACHING.join(',')} (library, what osdlabel sets)
  --gestures <list>         ${GESTURES.join(',')}
  --reps <n>                Repetitions; an even number balances the drawer order (4)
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
const count = (name, raw) => {
  const n = Number(raw);
  if (raw === '' || !Number.isInteger(n) || n < 0) {
    throw new Error(`--${name} expects whole numbers from 0: ${raw}`);
  }
  return n;
};
/** Numbers to sweep over: a repeated one would run, and be reported, as one configuration. */
const sweep = (name, raw, parse) => {
  if (raw === undefined) return [null];
  const values = raw.split(',').map((part) => parse(name, part.trim()));
  if (new Set(values).size < values.length) throw new Error(`--${name} repeats a value: ${raw}`);
  return values;
};
const polygonSize = (name, raw) => {
  const n = count(name, raw);
  if (n < 3) throw new Error(`--${name} expects at least 3 points: ${raw}`);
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
      drawers: { type: 'string', default: DRAWERS.join(',') },
      annotations: { type: 'string' },
      'polygon-points': { type: 'string' },
      'object-caching': { type: 'string', default: 'library' },
      gestures: { type: 'string', default: GESTURES.join(',') },
      reps: { type: 'string', default: '4' },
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
  if (v['polygon-points'] !== undefined && v.annotations === undefined) {
    throw new Error('--polygon-points needs --annotations: the standard six are fixed');
  }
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
    drawers: list(v.drawers).map((d) => oneOf('drawers', d, DRAWERS)),
    annotations: sweep('annotations', v.annotations, count),
    polygonPoints: sweep('polygon-points', v['polygon-points'], polygonSize),
    objectCaching: list(v['object-caching']).map((c) => oneOf('object-caching', c, CACHING)),
    gestures: list(v.gestures).map((g) => oneOf('gestures', g, GESTURES)),
    reps: positiveInt('reps', v.reps),
    durationMs: positiveInt('duration', v.duration),
    tileCache: positiveInt('tile-cache', v['tile-cache']),
    out: v.out
      ? resolveUserPath(v.out)
      : path.join(APP_DIR, 'results', new Date().toISOString().replace(/[:.]/g, '-')),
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
 * to back. Within each configuration the drawer that goes first alternates from
 * one repetition to the next, so with an even number of repetitions each goes
 * first equally often. With an odd number one drawer goes first once more, and
 * which one depends on the configuration, overlay on or off included. The object
 * caching settings run next to each other, in alternating order too.
 */
export function buildPlan({
  cells,
  overlays,
  reps,
  drawers = DRAWERS,
  annotations = [null],
  polygonPoints = [null],
  objectCaching = ['library'],
}) {
  const plan = [];
  for (let rep = 0; rep < reps; rep++) {
    let pair = 0;
    for (const n of cells) {
      for (const overlay of overlays) {
        // Without an overlay there is nothing to vary, and without at least
        // two annotations there is no polygon.
        const fields = (overlay ? annotations : [null]).flatMap((n) =>
          (n ?? 0) < 2 ? [[n, null]] : polygonPoints.map((points) => [n, points]),
        );
        for (const [amount, points] of fields) {
          const caching = overlay ? objectCaching : ['library'];
          // Numbered before the reversal, so a configuration keeps its number.
          const numbered = caching.map((c) => [c, pair++]);
          for (const [c, index] of rep % 2 === 0 ? numbered : numbered.reverse()) {
            const order = (rep + index) % 2 === 0 ? drawers : [...drawers].reverse();
            for (const drawer of order) {
              plan.push({
                rep,
                cells: n,
                overlay,
                annotations: amount,
                polygonPoints: points,
                objectCaching: c,
                drawer,
              });
            }
          }
        }
      }
    }
  }
  return plan;
}

/**
 * How long one page load may take. Loading, filling the caches and settling get
 * a fixed allowance. The timed passes come on top: the cold pan, and each
 * gesture up to three times (`MAX_WARM_RETRIES` in src/main.ts is 2).
 */
export const runTimeoutMs = ({ durationMs, gestures }) =>
  240_000 + durationMs * (1 + 3 * gestures.length);

/** Where the page loads the image from, and the folder Vite must be allowed to serve. */
function resolveImage(dzi) {
  if (/^https?:/.test(dzi)) {
    return { url: dzi, crossOrigin: true, name: path.posix.basename(new URL(dzi).pathname) };
  }
  const file = resolveUserPath(dzi);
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
      // main() handles Ctrl-C; Playwright would exit before the results are written.
      handleSIGINT: false,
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
    const result = await withTimeout(use(page), runTimeoutMs(options));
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

/** Did the browser go away? A page's own error can arrive just before that news does. */
async function isGone(browser) {
  for (let i = 0; i < 10 && browser.isConnected(); i++) await sleep(100);
  return !browser.isConnected();
}

const round = (values) => values.map((x) => Math.round(x * 1000) / 1000);

async function main() {
  const options = parseOptions(process.argv.slice(2));
  if (options.help) {
    console.log(HELP);
    return 0;
  }
  if (options.reps % 2 === 1 && !options.probe) {
    console.warn(
      `WARNING: --reps ${options.reps} is odd, so in each configuration one drawer goes first ` +
        'more often. Use an even number for results you mean to compare.',
    );
  }
  const image = options.probe ? null : resolveImage(options.dzi);
  const server = await startServer(image?.dir);
  const base = `http://127.0.0.1:${server.httpServer.address().port}/`;
  let browser;
  let interruptedAt = null;
  const onInterrupt = () => {
    if (interruptedAt === null) {
      interruptedAt = Date.now();
      console.error('\nInterrupted. Closing the browser; press Ctrl-C again to quit at once.');
      browser?.close().catch(() => {});
    } else if (Date.now() - interruptedAt > 1000) {
      // Sooner is the same key press, which pnpm passes on a second time.
      process.exit(130);
    }
  };
  process.on('SIGINT', onInterrupt);
  try {
    const launched = await launch(options);
    browser = launched.browser;
    const facts = await browserFacts(browser, base, options);
    console.log(
      `${facts.version}: ${facts.renderer}\n` +
        `idle frame ${facts.idleFrameMs?.toFixed(2)} ms, device pixel ratio ${facts.devicePixelRatio}, ` +
        `2D canvas ${facts.features?.['2d_canvas'] ?? 'unknown'}`,
    );
    const refused = refusal(options, facts);
    if (refused) {
      console.error(`${refused} Stopping.`);
      return 3;
    }
    if (options.probe) return 0;

    const plan = buildPlan(options);
    const meta = {
      startedAt: new Date().toISOString(),
      commit: gitHead(),
      // The parts that ran in software; empty for a run whose numbers count.
      software: softwareParts(facts),
      interrupted: null,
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
        drawers: options.drawers,
        annotations: options.annotations,
        polygonPoints: options.polygonPoints,
        objectCaching: options.objectCaching,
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
      const variant = [
        ...(config.annotations === null ? [] : [`${config.annotations}-annotations`]),
        ...(config.polygonPoints === null ? [] : [`${config.polygonPoints}-points`]),
        ...(config.objectCaching === 'library' ? [] : [`caching-${config.objectCaching}`]),
      ];
      const label = [
        `rep ${config.rep + 1}`,
        `${config.cells} cells`,
        `overlay ${config.overlay ? 'on' : 'off'}`,
        ...variant,
        config.drawer,
      ].join(', ');
      const interrupt = () => {
        const cause =
          interruptedAt === null ? 'the browser closed or crashed' : 'stopped by Ctrl-C';
        meta.interrupted = { reason: `${cause} at ${label}`, planned: plan.length };
        console.error(`INTERRUPTED: ${meta.interrupted.reason}`);
        save();
      };
      if (interruptedAt !== null || !browser.isConnected()) {
        interrupt();
        break;
      }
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
            const shot = `${[
              config.cells,
              config.overlay ? 'overlay' : 'plain',
              ...variant,
              config.drawer,
            ].join('-')}.png`;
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
            cacheRedraws: p.cacheRedraws,
          })),
        });
      } catch (e) {
        if (interruptedAt !== null || (await isGone(browser))) {
          interrupt();
          break;
        }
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
    return errors.length || meta.interrupted ? 1 : 0;
  } finally {
    process.off('SIGINT', onInterrupt);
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
