import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fieldLayout } from '../src/annotation-field.js';
import { GESTURES } from '../src/trajectory.js';
import {
  deletesSource,
  makeTempFolder,
  resolveUserPath,
  verifyFile,
} from '../scripts/lib/files.mjs';
import {
  findRenderNode,
  gpuLaunch,
  isSoftware,
  isUncapped,
  matches,
  refusal,
  softwareParts,
} from '../scripts/lib/gpu.mjs';
import { DEFAULT_SLIDE, saysCC0 } from '../scripts/lib/slide.mjs';
import {
  aggregate,
  cachingRatio,
  median,
  pairedRatio,
  quantile,
  summarizePhase,
} from '../scripts/lib/stats.mjs';
import { renderSummary } from '../scripts/lib/summary.mjs';
import { buildPlan, parseOptions, runTimeoutMs } from '../scripts/run.mjs';

const phase = (intervals) => ({
  gesture: 'zoom',
  cold: false,
  intervals,
  draw: intervals.map(() => 1),
  overlay: intervals.map(() => 0),
  tiles: intervals.map(() => 40),
  cacheRedraws: intervals.map(() => 6),
  draws: intervals.length,
  tilesLoaded: 0,
  uploadMs: 0,
});
const run = (drawer, rep, interval) => ({
  drawer,
  rep,
  cells: 1,
  overlay: true,
  settles: [],
  phases: [summarizePhase(phase([interval, interval, interval]))],
});

describe('stats', () => {
  it('takes nearest-rank quantiles', () => {
    expect(quantile([3, 1, 2], 0.5)).toBe(2);
    expect(quantile([1, 2, 3, 4], 0.99)).toBe(4);
    expect(quantile([], 0.5)).toBeNull();
  });

  it('takes the mean of the two middle values as the median of an even count', () => {
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([10, 2])).toBe(6);
    expect(median([3, 1, 2])).toBe(2);
    expect(median([])).toBeNull();
  });

  it('does not count a jittering 60 Hz frame as over 16.7 ms', () => {
    const s = summarizePhase(phase([16.6, 16.8, 17.2, 25, 33.4, 50]));
    expect(s.over16_7).toBe(3);
    expect(s.over33).toBe(1);
  });

  it('pairs the ratio within each rep', () => {
    const runs = [
      run('canvas', 0, 10),
      run('webgl', 0, 5),
      run('webgl', 1, 10),
      run('canvas', 1, 20),
    ];
    const cell = { cells: 1, overlay: true, gesture: 'zoom', cold: false, metric: 'frameMedian' };
    expect(pairedRatio(runs, cell)).toMatchObject({ mean: 0.5, min: 0.5, max: 0.5, reps: 2 });
    expect(pairedRatio(runs.slice(0, 1), cell)).toBeNull();
    expect(aggregate(runs)).toHaveLength(2);
  });

  it('keeps the caching settings apart, and pairs them within each rep', () => {
    const runs = [
      { ...run('canvas', 0, 10), annotations: 500, objectCaching: 'on' },
      { ...run('canvas', 0, 5), annotations: 500, objectCaching: 'off' },
      { ...run('canvas', 0, 1), annotations: 10, objectCaching: 'off' },
    ];
    expect(aggregate(runs)).toHaveLength(3);
    const cell = { ...runs[0], gesture: 'zoom', cold: false, metric: 'frameMedian' };
    expect(cachingRatio(runs, cell)).toMatchObject({ mean: 0.5, reps: 1 });
    expect(cachingRatio(runs, { ...cell, annotations: 10 })).toBeNull();
  });
});

describe('plan', () => {
  it('runs each pair back to back and alternates which drawer goes first', () => {
    const plan = buildPlan({ cells: [1, 4], overlays: [true, false], reps: 2 });
    expect(plan).toHaveLength(16);
    const firsts = plan.filter((_, i) => i % 2 === 0).map((c) => c.drawer);
    expect(firsts.filter((d) => d === 'canvas')).toHaveLength(4);
    // The same configuration starts with the other drawer in the next rep.
    expect(firsts.slice(0, 4)).not.toEqual(firsts.slice(4));
  });

  it('by default starts every configuration equally often with each drawer', () => {
    const options = parseOptions([]);
    expect(options.reps % 2).toBe(0);
    const canvasFirst = new Map();
    const plan = buildPlan(options);
    for (let i = 0; i < plan.length; i += 2) {
      const [first, second] = [plan[i], plan[i + 1]];
      expect({ ...second, drawer: first.drawer }).toEqual(first);
      expect(second.drawer).not.toBe(first.drawer);
      const key = `${first.cells}/${first.overlay}`;
      canvasFirst.set(key, (canvasFirst.get(key) ?? 0) + (first.drawer === 'canvas' ? 1 : 0));
    }
    expect(canvasFirst.size).toBe(6);
    expect([...canvasFirst.values()]).toEqual(Array(6).fill(options.reps / 2));
  });
});

describe('annotation variants', () => {
  const scene = {
    centerX: 0.5,
    centerY: 0.4,
    cellAspect: 0.6,
    zooms: { home: 1, pan: 4, deep: 16, magnified: 32 },
  };
  const options = parseOptions(
    '--drawers canvas --annotations 0,500 --object-caching on,off'.split(' '),
  );

  it('varies them only with the overlay on, each caching setting first equally often', () => {
    const plan = buildPlan({ ...options, cells: [1], reps: 2 });
    expect(plan.filter((c) => !c.overlay)).toHaveLength(2);
    expect(plan.filter((c) => c.overlay)).toHaveLength(8);
    const firsts = plan.filter((c) => c.annotations === 500).filter((_, i) => i % 2 === 0);
    expect(firsts.map((c) => c.objectCaching)).toEqual(['on', 'off']);
  });

  it('alternates the drawers within each caching setting', () => {
    const plan = buildPlan({ ...options, drawers: ['canvas', 'webgl'], cells: [1], reps: 2 });
    for (const caching of ['on', 'off']) {
      const mine = plan.filter((c) => c.annotations === 500 && c.objectCaching === caching);
      expect(mine).toHaveLength(4);
      expect(mine[0].drawer).toBe(mine[3].drawer);
      expect(mine[1].drawer).toBe(mine[2].drawer);
    }
  });

  it.each([
    ['--annotations', '-1'],
    ['--annotations', ''],
    ['--annotations', '500,500'],
    ['--annotations', '500,5e2'],
    ['--polygon-points', '20'],
    ['--object-caching', 'maybe'],
    ['--drawers', 'html'],
  ])('rejects %s %s', (flag, value) => {
    expect(() => parseOptions([`${flag}=${value}`])).toThrow();
  });

  it.each(['2', '20,20', 'many'])('rejects --polygon-points %s', (value) => {
    expect(() => parseOptions(['--annotations=10', `--polygon-points=${value}`])).toThrow();
  });

  it('varies the polygons only where there are any', () => {
    const swept = parseOptions(
      '--annotations 0,500 --polygon-points 20,2000 --overlay on --drawers canvas'.split(' '),
    );
    const plan = buildPlan({ ...swept, cells: [1], reps: 1 });
    expect(plan.map((c) => [c.annotations, c.polygonPoints])).toEqual([
      [0, null],
      [500, 20],
      [500, 2000],
    ]);
  });

  it('resamples the same polygons when given more points', () => {
    const polygon = (points) => fieldLayout(2, scene, 10_000, points)[1].points;
    const [coarse, fine] = [polygon(20), polygon(2000)];
    expect(fine).toHaveLength(2000);
    for (const [i, p] of coarse.entries()) {
      expect(fine[i * 100].x).toBeCloseTo(p.x);
      expect(fine[i * 100].y).toBeCloseTo(p.y);
    }
  });

  it('lays out the same field every time, a third of each kind', () => {
    const field = fieldLayout(9, scene, 10_000);
    expect(field).toEqual(fieldLayout(9, scene, 10_000));
    for (const kind of ['rectangle', 'polygon', 'point']) {
      expect(field.filter((s) => s.kind === kind)).toHaveLength(3);
    }
    expect(field.find((s) => s.kind === 'polygon').points).toHaveLength(20);
  });
});

describe('options', () => {
  it('has the page and the script agree on the gestures', () => {
    expect(parseOptions([]).gestures).toEqual([...GESTURES]);
  });

  it('parses a full command line, with or without a separator', () => {
    const o = parseOptions(['--', '--gpu', 'intel', '--dpr', '2', '--window', '1920x1080']);
    expect(o).toMatchObject({ gpu: 'intel', dpr: 2, window: [1920, 1080] });
  });

  it('takes --out relative to where the user typed the command', () => {
    vi.stubEnv('INIT_CWD', path.resolve('/somewhere'));
    try {
      expect(parseOptions(['--out', 'myout']).out).toBe(path.resolve('/somewhere/myout'));
      expect(resolveUserPath(path.resolve('/abs/x'))).toBe(path.resolve('/abs/x'));
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('gives a page load time for every timed pass, however long', () => {
    // The cold pan, then two gestures at up to three passes each.
    const timed = 7 * 600_000;
    const options = parseOptions(['--duration', '600000', '--gestures', 'zoom,pan-deep']);
    expect(runTimeoutMs(options)).toBe(timed + 240_000);
  });

  it.each([
    ['--gpu', 'amd'],
    ['--window', 'big'],
    ['--reps', '0'],
    ['--center', '2,0.5'],
    ['--gestures', 'spin'],
    ['--unknown', 'x'],
  ])('rejects %s %s', (flag, value) => {
    expect(() => parseOptions([flag, value])).toThrow();
  });
});

describe('gpu', () => {
  it('only accepts the renderer that was asked for', () => {
    const nvidia =
      'ANGLE (NVIDIA Corporation, NVIDIA RTX A2000 Laptop GPU/PCIe/SSE2, OpenGL ES 3.2)';
    const intel = 'ANGLE (Intel, Mesa Intel(R) UHD Graphics (TGL GT1), OpenGL ES 3.2)';
    expect(matches('nvidia', nvidia)).toBe(true);
    expect(matches('intel', nvidia)).toBe(false);
    expect(matches('intel', intel)).toBe(true);
    expect(matches('intel', null)).toBe(false);
    expect(isSoftware('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))')).toBe(true);
    expect(isSoftware(intel)).toBe(false);
  });

  it('points Chrome at Mesa and the Intel render node', () => {
    const { env, args } = gpuLaunch('intel', {
      exists: () => true,
      renderNode: '/dev/dri/renderD129',
    });
    expect(env.__EGL_VENDOR_LIBRARY_FILENAMES).toContain('50_mesa.json');
    expect(args).toEqual(['--render-node-override=/dev/dri/renderD129']);
    expect(gpuLaunch('auto')).toEqual({ env: {}, args: [] });
  });

  it('points Chrome at the NVIDIA render node only when there is a choice', () => {
    const drm = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-drawer-drm-'));
    const addGpu = (node, vendor) => {
      fs.mkdirSync(path.join(drm, node, 'device'), { recursive: true });
      fs.writeFileSync(path.join(drm, node, 'device', 'vendor'), `${vendor}\n`);
    };
    try {
      addGpu('renderD128', '0x10de');
      expect(findRenderNode('nvidia', drm)).toBeNull();
      addGpu('renderD128', '0x8086');
      addGpu('renderD129', '0x10de');
      expect(findRenderNode('nvidia', drm)).toBe('/dev/dri/renderD129');
      expect(findRenderNode('intel', drm)).toBe('/dev/dri/renderD128');
    } finally {
      fs.rmSync(drm, { recursive: true });
    }
    expect(gpuLaunch('nvidia', { renderNode: '/dev/dri/renderD129' }).args).toEqual([
      '--render-node-override=/dev/dri/renderD129',
    ]);
    expect(gpuLaunch('nvidia', { renderNode: null }).args).toEqual([]);
  });
});

describe('guards', () => {
  const facts = {
    renderer: 'ANGLE (Intel, Mesa Intel(R) UHD Graphics (TGL GT1), OpenGL ES 3.2)',
    features: { '2d_canvas': 'enabled' },
    idleFrameMs: 0.06,
  };
  const options = { gpu: 'auto', uncapped: true, allowSoftware: false };

  it.each([
    [0.06, true],
    [0.18, true],
    [2, false], // 500 Hz
    [1000 / 165, false],
    [1000 / 144, false],
    [1000 / 120, false],
    [1000 / 60, false],
    [null, false],
    [undefined, false],
  ])('an idle frame of %s ms counts as uncapped: %s', (ms, expected) => {
    expect(isUncapped(ms)).toBe(expected);
    const refused = refusal(options, { ...facts, idleFrameMs: ms });
    if (expected) expect(refused).toBeNull();
    else expect(refused).toMatch(/still capped/);
    expect(refusal({ ...options, uncapped: false }, { ...facts, idleFrameMs: ms })).toBeNull();
  });

  it.each(['disabled_software', 'unavailable_software', 'disabled_off', undefined])(
    'refuses a 2D canvas that Chrome reports as %s, unless told otherwise',
    (status) => {
      const soft = { ...facts, features: { '2d_canvas': status } };
      expect(refusal(options, soft)).toMatch(/2D canvas is not hardware accelerated/);
      expect(refusal({ ...options, allowSoftware: true }, soft)).toBeNull();
      expect(softwareParts(soft)).toEqual(['2D canvas']);
    },
  );

  it('refuses software WebGL and the wrong GPU', () => {
    expect(softwareParts(facts)).toEqual([]);
    expect(refusal(options, { ...facts, renderer: 'SwiftShader' })).toMatch(/No hardware WebGL/);
    expect(refusal({ ...options, gpu: 'nvidia' }, facts)).toMatch(/Asked for nvidia/);
  });
});

describe('summary', () => {
  const results = (meta = {}) => ({
    meta: {
      software: [],
      interrupted: null,
      browser: { renderer: 'GPU', version: '1', idleFrameMs: 0.06, devicePixelRatio: 1 },
      image: { name: 'x.dzi', size: [10, 10] },
      options: { gpu: 'auto', uncapped: true, window: [800, 600], reps: 2, durationMs: 100 },
      ...meta,
    },
    // WebGL takes 1/4 of canvas's time, then all of it: geometric mean 0.50,
    // arithmetic mean 0.63.
    runs: [run('canvas', 0, 8), run('webgl', 0, 2), run('webgl', 1, 8), run('canvas', 1, 8)],
    errors: [],
  });

  it('compares caching off with on only when both ran', () => {
    const runs = ['on', 'off'].map((objectCaching, i) => ({
      ...run('canvas', 0, 10 / (i + 1)),
      annotations: 500,
      objectCaching,
    }));
    const text = renderSummary({ ...results(), runs });
    expect(text).toContain('| 1 | 500 | zoom | canvas | 0.50 (0.50–0.50) |');
    expect(text).toContain('| 1 | on, 500 annotations, caching off | zoom | canvas | 5.00 |');
    expect(renderSummary({ ...results(), runs: runs.slice(0, 1) })).not.toContain('relative to on');
  });

  it('reports the geometric mean of the ratios and the median over reps', () => {
    const text = renderSummary(results());
    expect(text).toContain('| 1 | on | zoom | 0.50 (0.25–1.00) |');
    expect(text).toContain('| 1 | on | zoom | webgl | 5.00 |');
    expect(text).toContain('uncapped (idle frame 0.06 ms)');
    expect(text).not.toMatch(/WARNING|INTERRUPTED/);
  });

  it('adds the annotation columns only to a run that varies the annotations', () => {
    expect(renderSummary(results())).not.toMatch(/sync p95|Cache redraws/);
    const runs = [{ ...run('canvas', 0, 8), annotations: 500, polygonPoints: 2000 }];
    const text = renderSummary({ ...results(), runs });
    expect(text).toMatch(/overlay sync \| sync p95 \| Cache redraws/);
    expect(text).toContain('| 1 | on, 500 annotations, 2000-point polygons | zoom |');
  });

  it('puts the software warning right under the title', () => {
    const lines = renderSummary(results({ software: ['2D canvas'] })).split('\n');
    expect(lines[2]).toMatch(/^\*\*WARNING: software rendering \(2D canvas\)/);
  });

  it('marks an interrupted run, even one with nothing recorded', () => {
    const interrupted = { reason: 'the browser closed or crashed at rep 1', planned: 8 };
    const lines = renderSummary(results({ interrupted })).split('\n');
    expect(lines[2]).toMatch(/^\*\*INTERRUPTED: the browser closed .* 4 of 8 runs/);
    const empty = renderSummary({ ...results({ interrupted }), runs: [] });
    expect(empty).toContain('0 of 8 runs');
  });
});

describe('fetch-data files', () => {
  let dir;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-drawer-files-'));
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true });
  });

  it('never builds in a path that exists, such as an input called <name>.part', () => {
    const input = path.join(dir, 'foo.part');
    fs.writeFileSync(input, 'slide');
    const folder = path.join(dir, path.parse(input).name);
    const [a, b] = [makeTempFolder(folder), makeTempFolder(folder)];
    expect(new Set([input, folder, a, b]).size).toBe(4);
    expect(path.dirname(a)).toBe(dir);
    expect(fs.readFileSync(input, 'utf8')).toBe('slide');
  });

  it('deletes only a source it fetched', () => {
    expect(deletesSource({ keep: false })).toBe(true);
    expect(deletesSource({ keep: true })).toBe(false);
    expect(deletesSource({ from: 'x.tif', keep: false })).toBe(false);
  });

  it('checks the digest and leaves a mismatching file alone', async () => {
    const file = path.join(dir, 'slide.tif');
    fs.writeFileSync(file, 'hello');
    await expect(
      verifyFile(file, 'md5', '5d41402abc4b2a76b9719d911017c592'),
    ).resolves.toBeUndefined();
    await expect(verifyFile(file, 'md5', DEFAULT_SLIDE.md5)).rejects.toThrow(/checksum mismatch/);
    expect(fs.readFileSync(file, 'utf8')).toBe('hello');
  });
});

describe('slide', () => {
  it('opens the slide that fetch-data makes', () => {
    const { name } = DEFAULT_SLIDE;
    expect(parseOptions([]).dzi.endsWith(path.join('data', name, `${name}.dzi`))).toBe(true);
  });

  it('accepts only the CC0 wording of the licence file', () => {
    expect(saysCC0('Centre\n\nCAMELYON16 data set is available under CC0.\n')).toBe(true);
    expect(saysCC0('CAMELYON16 data set is available under CC BY-NC 4.0.')).toBe(false);
    expect(saysCC0('')).toBe(false);
  });
});
