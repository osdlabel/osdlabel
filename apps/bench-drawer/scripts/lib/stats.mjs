/**
 * A 60 Hz frame is 16.67 ms and the timestamps jitter, so a strict "over 16.7"
 * would count about half of perfectly paced frames. Both limits get this much
 * tolerance. `raw.json` keeps every interval for any other limit.
 */
export const LIMIT_TOLERANCE_MS = 1;

/** Nearest-rank quantile of an unsorted array; null when empty. */
export function quantile(values, q) {
  if (values.length === 0) return null;
  const sorted = Float64Array.from(values).sort();
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
}

/** The middle value, or the mean of the two middle values; null when empty. */
export function median(values) {
  if (values.length === 0) return null;
  const sorted = Float64Array.from(values).sort();
  const half = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

const mean = (values) =>
  values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;

/** One timed stretch of one run, reduced to the reported numbers. */
export function summarizePhase(phase) {
  const over = (limit) => phase.intervals.filter((x) => x > limit + LIMIT_TOLERANCE_MS).length;
  return {
    gesture: phase.gesture,
    cold: phase.cold,
    frames: phase.intervals.length,
    frameMedian: median(phase.intervals),
    frameP95: quantile(phase.intervals, 0.95),
    frameP99: quantile(phase.intervals, 0.99),
    over16_7: over(16.7),
    over33: over(33.3),
    drawMedian: median(phase.draw),
    drawP95: quantile(phase.draw, 0.95),
    overlayMedian: median(phase.overlay),
    tilesMean: mean(phase.tiles),
    drawsPerFrame: phase.draws / phase.intervals.length,
    tilesLoaded: phase.tilesLoaded,
    uploadMs: phase.uploadMs,
  };
}

const METRICS = [
  'frames',
  'frameMedian',
  'frameP95',
  'frameP99',
  'drawMedian',
  'drawP95',
  'overlayMedian',
  'tilesMean',
  'drawsPerFrame',
  'tilesLoaded',
  'uploadMs',
];

/**
 * Collapse repetitions: the median over reps of each metric, and the total of
 * each over-limit count. One row per (cells, overlay, gesture, cold, drawer).
 */
export function aggregate(runs) {
  const groups = new Map();
  for (const run of runs) {
    for (const phase of run.phases) {
      const key = JSON.stringify([run.cells, run.overlay, phase.gesture, phase.cold, run.drawer]);
      const group = groups.get(key) ?? {
        cells: run.cells,
        overlay: run.overlay,
        gesture: phase.gesture,
        cold: phase.cold,
        drawer: run.drawer,
        reps: [],
      };
      group.reps.push({ rep: run.rep, ...phase });
      groups.set(key, group);
    }
  }
  return [...groups.values()].map(({ reps, ...id }) => ({
    ...id,
    reps: reps.length,
    ...Object.fromEntries(METRICS.map((m) => [m, median(reps.map((r) => r[m]))])),
    over16_7: reps.reduce((a, r) => a + r.over16_7, 0),
    over33: reps.reduce((a, r) => a + r.over33, 0),
    totalFrames: reps.reduce((a, r) => a + r.frames, 0),
  }));
}

/**
 * WebGL divided by canvas for one metric, paired within each rep: the
 * geometric mean and the range over reps. Below 1 means WebGL is faster.
 */
export function pairedRatio(runs, { cells, overlay, gesture, cold, metric }) {
  const value = (run) =>
    run?.phases.find((p) => p.gesture === gesture && p.cold === cold)?.[metric];
  const mine = runs.filter((r) => r.cells === cells && r.overlay === overlay);
  const ratios = [];
  for (const canvas of mine.filter((r) => r.drawer === 'canvas')) {
    const webgl = mine.find((r) => r.drawer === 'webgl' && r.rep === canvas.rep);
    const [a, b] = [value(canvas), value(webgl)];
    if (a > 0 && b > 0) ratios.push(b / a);
  }
  if (ratios.length === 0) return null;
  return {
    mean: Math.exp(mean(ratios.map(Math.log))),
    min: Math.min(...ratios),
    max: Math.max(...ratios),
    reps: ratios.length,
  };
}
