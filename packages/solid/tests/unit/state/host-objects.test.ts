import { describe, it, expect } from 'vitest';
import { createComponent, createEffect, createRoot, untrack } from 'solid-js';
import { createStore } from 'solid-js/store';
import { createAnnotationId } from '@osdlabel/annotation';
import { createAnnotationContextId, type AnnotationContext } from '@osdlabel/annotation-context';
import { createImageId } from '@osdlabel/viewer-api';
import { createAnnotationFromGeometry, type OsdAnnotation } from 'osdlabel';
import {
  AnnotatorProvider,
  useAnnotator,
  type AnnotatorProviderProps,
} from '../../../src/state/annotator-context.js';

/**
 * What a host passes in stays the host's: the store keeps a copy, so neither
 * side sees the other's changes. Mirrored for React in
 * `packages/react/tests/unit/state/host-objects.test.tsx`, where the store
 * would freeze an object it adopted, as this one would write into it.
 */

const imageId = createImageId('img-1');
const contextId = createAnnotationContextId('ctx-1');
const a1 = createAnnotationId('a1');
const polygon = (id: string) =>
  createAnnotationFromGeometry(
    {
      type: 'polygon',
      points: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ],
    },
    { id: createAnnotationId(id), imageId, contextId, toolType: 'polyline' },
  );
/** A document as a host holds it: plain, mutable data. */
const makeDoc = (): Record<string, Record<string, OsdAnnotation>> => ({
  [imageId]: { a1: { ...polygon('a1'), createdAt: 'then', updatedAt: 'then' } },
});
const makeContexts = (): AnnotationContext[] => [
  { id: contextId, label: 'One', tools: [{ type: 'polyline', maxCount: 5 }] },
];

function mountProvider(props: Omit<AnnotatorProviderProps, 'children'> = {}) {
  let ctx: ReturnType<typeof useAnnotator> | undefined;
  createRoot(() =>
    createComponent(AnnotatorProvider, {
      ...props,
      get children() {
        untrack(() => (ctx = useAnnotator()));
        return null;
      },
    }),
  );
  return {
    actions: ctx!.actions,
    annotations: () => ctx!.annotationState.byImage[imageId] ?? {},
    contexts: () => ctx!.contextState.contexts,
    displayed: () => ctx!.contextState.displayedContextIds,
  };
}
type Harness = ReturnType<typeof mountProvider>;

/** Adds, changes and deletes annotations, as a user would. */
function edit({ actions }: Harness): void {
  actions.addAnnotation(polygon('a2'));
  actions.updateAnnotation(a1, imageId, { label: 'edited' });
  actions.deleteAnnotation(a1, imageId);
}

/** `value` and everything in it: neither frozen nor marked by a store. */
function expectUntouched(value: unknown): void {
  if (typeof value !== 'object' || value === null) return;
  expect(Object.isFrozen(value)).toBe(false);
  expect(Object.getOwnPropertySymbols(value)).toEqual([]);
  for (const nested of Object.values(value)) expectUntouched(nested);
}

describe('objects a host passes in', () => {
  it.each<[string, (doc: ReturnType<typeof makeDoc>) => Harness]>([
    [
      'loadAnnotations',
      (doc) => {
        const h = mountProvider();
        h.actions.loadAnnotations(doc);
        return h;
      },
    ],
    ['initialAnnotations', (doc) => mountProvider({ initialAnnotations: doc })],
  ])('%s leaves the document as it was, after edits too', (_name, load) => {
    const doc = makeDoc();
    const h = load(doc);
    void JSON.stringify(h.annotations());
    expectUntouched(doc);
    edit(h);
    expect(Object.keys(h.annotations())).toEqual(['a2']);
    expect(doc).toEqual(makeDoc());
    expectUntouched(doc);
  });

  it('two annotators loaded from one document do not share edits', () => {
    const doc = makeDoc();
    const first = mountProvider();
    const second = mountProvider();
    first.actions.loadAnnotations(doc);
    second.actions.loadAnnotations(doc);
    edit(first);
    expect(Object.keys(second.annotations())).toEqual(['a1']);
    expect(second.annotations()[a1]!.label).toBeUndefined();
  });

  it('a later change to the document does not reach the store', () => {
    const doc = makeDoc();
    const h = mountProvider();
    h.actions.loadAnnotations(doc);
    const { points } = doc[imageId]!['a1']!.geometry as unknown as { points: { x: number }[] };
    points[0]!.x = 99;
    delete doc[imageId]!['a1'];
    const { geometry } = h.annotations()[a1]!;
    expect(geometry.type === 'polygon' && geometry.points[0]).toEqual({ x: 0, y: 0 });
  });

  it('loads a deeply frozen document', () => {
    const doc = makeDoc();
    const freeze = (value: unknown): void => {
      if (typeof value !== 'object' || value === null) return;
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    };
    freeze(doc);
    const h = mountProvider();
    h.actions.loadAnnotations(doc);
    edit(h);
    expect(Object.keys(h.annotations())).toEqual(['a2']);
  });

  it('addAnnotation, updateAnnotation and updateAnnotations leave theirs as they were', () => {
    const h = mountProvider();
    const annotation = polygon('a1');
    const { geometry, rawAnnotationData } = polygon('a1');
    const patch = { geometry, rawAnnotationData };
    const updates = [{ id: a1, patch: { geometry: polygon('a1').geometry } }];
    h.actions.addAnnotation(annotation);
    void JSON.stringify(h.annotations());
    h.actions.updateAnnotation(a1, imageId, patch);
    void JSON.stringify(h.annotations());
    h.actions.updateAnnotations(imageId, updates);
    void JSON.stringify(h.annotations());
    expectUntouched(annotation);
    expectUntouched(patch);
    expectUntouched(updates);
  });

  it('setContexts and setDisplayedContexts leave theirs as they were', () => {
    const h = mountProvider();
    const contexts = makeContexts();
    const displayed = [contextId];
    h.actions.setContexts(contexts);
    h.actions.setDisplayedContexts(displayed);
    void JSON.stringify([h.contexts(), h.displayed()]);
    expectUntouched(contexts);
    expectUntouched(displayed);
    contexts.push({ id: createAnnotationContextId('ctx-2'), label: 'Two', tools: [] });
    displayed.length = 0;
    expect(h.contexts()).toHaveLength(1);
    expect(h.displayed()).toEqual([contextId]);
  });

  it('does not subscribe a host effect to the store it passes in', () => {
    const [doc, setDoc] = createStore(makeDoc());
    const [contexts, setContexts] = createStore(makeContexts());
    const h = mountProvider();
    let runs = 0;
    createRoot(() => {
      createEffect(() => {
        runs += 1;
        h.actions.loadAnnotations(doc);
        h.actions.setContexts(contexts);
      });
    });
    setDoc(imageId, 'a1', { label: 'changed' });
    setContexts(0, { label: 'changed' });
    expect(runs).toBe(1);
  });
});
