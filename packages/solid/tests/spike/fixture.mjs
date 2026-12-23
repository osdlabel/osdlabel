const TOOLS = ['rectangle', 'circle', 'line', 'point', 'polyline', 'freeHandPath'];
export const ann = (i, img, ctx = 'c0') => ({
  id: `a${i}`,
  imageId: img,
  contextId: ctx,
  toolType: TOOLS[i % TOOLS.length],
  geometry: { type: 'point', position: { x: i, y: i } },
  rawAnnotationData: { format: 'fabric', fabricVersion: '7', data: {} },
});
export function fill(store, n, images = 4) {
  const by = {};
  for (let i = 0; i < n; i++)
    (by[`i${i % images}`] ??= {})[`a${i}`] = {
      ...ann(i, `i${i % images}`, `c${i % 2}`),
      createdAt: '',
      updatedAt: '',
    };
  store.actions.loadAnnotations(by);
  store.actions.setContexts(
    ['c0', 'c1'].map((id) => ({
      id,
      label: id,
      tools: [...TOOLS, 'segmentationBrush'].map((type) => ({ type, maxCount: 1e6 })),
    })),
  );
  store.actions.setActiveContext('c0');
  store.actions.assignImageToCell(0, 'i0');
}
