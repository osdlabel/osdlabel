import { aggregate, cachingRatio, median, pairedRatio } from './stats.mjs';

const num = (x, digits = 2) => (x === null || x === undefined ? '–' : x.toFixed(digits));

function table(headers, rows) {
  return [
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n');
}

const ratio = (r) => (r ? `${num(r.mean)} (${num(r.min)}–${num(r.max)})` : '–');

/** The markdown summary of a run: `results` is the object written to results.json. */
export function renderSummary({ meta, runs, errors }) {
  const rows = aggregate(runs);
  const warm = rows.filter((r) => !r.cold);
  const cold = rows.filter((r) => r.cold);
  const onOff = (b) => (b ? 'on' : 'off');
  const polygons = (r) =>
    typeof r.polygonPoints === 'number' ? [`${r.polygonPoints}-point polygons`] : [];
  // Only a run that varies the annotations gets the columns about them.
  const varied = runs.some(
    (r) => typeof r.annotations === 'number' || ['on', 'off'].includes(r.objectCaching),
  );
  /** The overlay column: off, or on with whatever was asked of its annotations. */
  const overlayLabel = (r) =>
    [
      onOff(r.overlay),
      ...(typeof r.annotations === 'number' ? [`${r.annotations} annotations`] : []),
      ...polygons(r),
      ...(r.objectCaching === 'on' || r.objectCaching === 'off'
        ? [`caching ${r.objectCaching}`]
        : []),
    ].join(', ');

  const frameTable = (list) =>
    table(
      [
        'Cells',
        'Overlay',
        'Gesture',
        'Drawer',
        'Frame median',
        'p95',
        'p99',
        '>16.7',
        '>33',
        'Frames',
        'draw() median',
        'draw() p95',
        'overlay sync',
        ...(varied ? ['sync p95', 'Cache redraws'] : []),
        'Tiles/frame',
        'Tiles loaded',
        'Upload total',
      ],
      list.map((r) => [
        r.cells,
        overlayLabel(r),
        r.gesture,
        r.drawer,
        num(r.frameMedian),
        num(r.frameP95),
        num(r.frameP99),
        r.over16_7,
        r.over33,
        r.totalFrames,
        num(r.drawMedian, 3),
        num(r.drawP95, 3),
        num(r.overlayMedian, 3),
        ...(varied ? [num(r.overlayP95, 3), num(r.cacheRedrawsMean, 1)] : []),
        num(r.tilesMean, 1),
        num(r.tilesLoaded, 0),
        num(r.uploadMs, 1),
      ]),
    );

  const seen = new Set();
  const pairs = warm.filter((r) => {
    const key = `${r.cells}/${overlayLabel(r)}/${r.gesture}`;
    return seen.has(key) ? false : seen.add(key);
  });
  const cachingPairs = warm.filter(
    (r) => r.objectCaching === 'on' && cachingRatio(runs, { ...r, metric: 'frameMedian' }),
  );

  const settles = new Map();
  for (const run of runs) {
    run.settles.forEach((s, stop) => {
      const key = `${run.cells}|${overlayLabel(run)}|${stop}`;
      const entry = settles.get(key) ?? {
        run,
        stop,
        imageZoom: s.imageZoom,
        canvas: [],
        webgl: [],
      };
      entry[run.drawer].push(s.ms);
      settles.set(key, entry);
    });
  }

  const { interrupted } = meta;
  const warnings = [
    ...(meta.software.length
      ? [
          `**WARNING: software rendering (${meta.software.join(' and ')}). These numbers mean nothing; this run only shows that the bench works.**`,
        ]
      : []),
    ...(interrupted
      ? [
          `**INTERRUPTED: ${interrupted.reason}. ${runs.length} of ${interrupted.planned} runs were recorded, so the tables are incomplete.**`,
        ]
      : []),
  ];

  return `# Drawer bench: ${meta.browser.renderer ?? 'no WebGL'}

${warnings.map((w) => `${w}\n\n`).join('')}- Browser: ${meta.browser.version}, ${meta.options.headless ? 'headless' : 'headed'}, frame rate ${meta.options.uncapped ? 'uncapped' : 'capped by the display'} (idle frame ${num(meta.browser.idleFrameMs)} ms)
- GPU asked for: \`${meta.options.gpu}\`; WebGL renderer reported: \`${meta.browser.renderer}\`
- 2D canvas: \`${meta.browser.features?.['2d_canvas'] ?? 'unknown'}\`; GPU compositing: \`${meta.browser.features?.gpu_compositing ?? 'unknown'}\`
- Window ${meta.options.window.join('x')} CSS px at device pixel ratio ${meta.browser.devicePixelRatio}
- Image: ${meta.image.name}, ${meta.image.size?.join('x') ?? 'unknown size'}
- ${meta.options.reps} repetitions of ${meta.options.durationMs} ms per gesture; ${errors.length} failed runs

Times are in ms. Each value is the median over repetitions of that repetition's
statistic. \`>16.7\` and \`>33\` are totals over all repetitions, with 1 ms of
tolerance. \`draw()\` and overlay sync are summed over the cells of one frame.
\`draw()\` is main-thread time only: a GPU-backed 2D canvas records its commands
there and rasterizes later. Compare the drawers by frame time, uncapped.

## WebGL relative to canvas, tiles cached

WebGL divided by canvas, paired within each repetition: mean (range). Below 1
means WebGL is faster.${meta.options.uncapped ? '' : ' The display caps this run, so a frame ratio of 1.00 says nothing about headroom.'}

${table(
  ['Cells', 'Overlay', 'Gesture', 'Frame median', 'Frame p95', 'draw() median'],
  pairs.map((r) => [
    r.cells,
    overlayLabel(r),
    r.gesture,
    ...['frameMedian', 'frameP95', 'drawMedian'].map((metric) =>
      ratio(pairedRatio(runs, { ...r, metric })),
    ),
  ]),
)}
${
  cachingPairs.length
    ? `
## Fabric object caching off relative to on, tiles cached

Off divided by on, paired within each repetition: mean (range). Below 1 means off is faster.

${table(
  ['Cells', 'Annotations', 'Gesture', 'Drawer', 'Frame median', 'Frame p95', 'overlay sync'],
  cachingPairs.map((r) => [
    r.cells,
    [r.annotations ?? 6, ...polygons(r)].join(', '),
    r.gesture,
    r.drawer,
    ...['frameMedian', 'frameP95', 'overlayMedian'].map((metric) =>
      ratio(cachingRatio(runs, { ...r, metric })),
    ),
  ]),
)}
`
    : ''
}
## Tiles cached

"Tiles loaded" should be 0: anything else means the pass was not fully cached.

${frameTable(warm)}

## Cold: first visit, tiles loading while moving

${frameTable(cold)}

## End of zoom to fully loaded

Median over repetitions, until every cell reports fully loaded. First visit to each level.

${table(
  ['Cells', 'Overlay', 'Stop', 'Screen px per image px', 'Canvas', 'WebGL'],
  [...settles.values()].map((s) => [
    s.run.cells,
    overlayLabel(s.run),
    s.stop + 1,
    num(s.imageZoom, 3),
    num(median(s.canvas), 0),
    num(median(s.webgl), 0),
  ]),
)}
${errors.length ? `\n## Failed runs\n\n${errors.map((e) => `- ${e.label}: ${e.message}`).join('\n')}\n` : ''}`;
}
