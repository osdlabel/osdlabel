import { describe, expect, it } from 'vitest';
import { GESTURES } from '../src/trajectory.js';
import { gpuLaunch, isSoftware, matches } from '../scripts/lib/gpu.mjs';
import { aggregate, pairedRatio, quantile, summarizePhase } from '../scripts/lib/stats.mjs';
import { buildPlan, parseOptions } from '../scripts/run.mjs';

const phase = (intervals) => ({
  gesture: 'zoom',
  cold: false,
  intervals,
  draw: intervals.map(() => 1),
  overlay: intervals.map(() => 0),
  tiles: intervals.map(() => 40),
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
});

describe('options', () => {
  it('has the page and the script agree on the gestures', () => {
    expect(parseOptions([]).gestures).toEqual([...GESTURES]);
  });

  it('parses a full command line, with or without a separator', () => {
    const o = parseOptions(['--', '--gpu', 'intel', '--dpr', '2', '--window', '1920x1080']);
    expect(o).toMatchObject({ gpu: 'intel', dpr: 2, window: [1920, 1080] });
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
});
