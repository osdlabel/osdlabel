import { describe, it, expect } from 'vitest';
import { createComponent, createEffect, createRoot, untrack } from 'solid-js';
import { createStore } from 'solid-js/store';
import { createAnnotationId, type AnnotationId } from '@osdlabel/annotation';
import { createAnnotationContextId, type AnnotationContext } from '@osdlabel/annotation-context';
import { createImageId, type ImageId } from '@osdlabel/viewer-api';
import { createAnnotationFromGeometry, deserialize, serialize, type OsdAnnotation } from 'osdlabel';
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
    state: () => ctx!.annotationState,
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

  // Ids are the host's to choose, and these name something every plain object
  // inherits. `deserialize` returns maps without a prototype for the same reason.
  describe('ids an object inherits a property for', () => {
    const HOSTILE = ['constructor', '__proto__', 'toString', 'hasOwnProperty'];
    const pairs = HOSTILE.flatMap((id): [string, string][] => [
      [id, 'a1'],
      ['img', id],
      [id, id],
    ]);
    const globals = () =>
      [Object, Object.prototype, Object.prototype.toString].map((o) =>
        Object.getOwnPropertyNames(o),
      );

    it.each(pairs)('image %s, annotation %s: add, load, update and delete', (image, id) => {
      const before = globals();
      const at = { imageId: createImageId(image), annotationId: createAnnotationId(id) };
      const fresh = { ...polygon(id), imageId: at.imageId };
      const h = mountProvider();
      const read = () => {
        const { byImage } = h.state();
        const images = Object.keys(byImage) as (keyof typeof byImage)[];
        const found = images.flatMap((key) => Object.values(byImage[key]!));
        return { images, found, direct: byImage[at.imageId]?.[at.annotationId] };
      };
      const expectOnly = (label: string | undefined) => {
        const { images, found, direct } = read();
        expect(images).toEqual([image]);
        expect(found).toHaveLength(1);
        expect(direct).toMatchObject({ id, imageId: image });
        expect(direct!.label).toBe(label);
        expect(globals()).toEqual(before);
      };

      // Nothing is there yet, whatever the maps would inherit.
      h.actions.updateAnnotation(at.annotationId, at.imageId, { label: 'none' });
      h.actions.updateAnnotations(at.imageId, [{ id: at.annotationId, patch: { label: 'none' } }]);
      h.actions.deleteAnnotation(at.annotationId, at.imageId);
      expect(read().images).toEqual([]);
      expect(h.state().changeCounter).toBe(0);

      h.actions.addAnnotation(fresh);
      expectOnly(undefined);

      const saved = serialize(h.state());
      h.actions.loadAnnotations({});
      expect(read().images).toEqual([]);
      h.actions.loadAnnotations(deserialize(saved).byImage);
      expectOnly(undefined);
      h.actions.updateAnnotation(at.annotationId, at.imageId, { label: 'one' });
      expectOnly('one');
      h.actions.updateAnnotations(at.imageId, [{ id: at.annotationId, patch: { label: 'two' } }]);
      expectOnly('two');
      h.actions.addAnnotation({ ...polygon('other'), imageId: at.imageId });
      expect(read().found.map((a) => a.id)).toEqual([id, 'other']);
      h.actions.deleteAnnotation(createAnnotationId('other'), at.imageId);
      expectOnly('two');
      h.actions.deleteAnnotation(at.annotationId, at.imageId);
      expect(read().found).toEqual([]);
      expect(globals()).toEqual(before);
      // The page still works: this failed once a load had written to a global.
      expect(() => deserialize(saved)).not.toThrow();
    });
  });

  describe('loading the state back with one annotation changed', () => {
    const imageTwo = createImageId('img-two');
    const setUp = () => {
      const h = mountProvider();
      for (const id of ['a1', 'a2']) h.actions.addAnnotation(polygon(id));
      h.actions.addAnnotation({ ...polygon('b1'), imageId: imageTwo });
      return h;
    };
    const identities = (h: Harness) => {
      const { byImage } = h.state();
      const [a, b] = [byImage[imageId]!, byImage[imageTwo]!];
      const [a1, a2, b1] = ['a1', 'a2', 'b1'].map(createAnnotationId) as [
        AnnotationId,
        AnnotationId,
        AnnotationId,
      ];
      return { mapB: b, a1: a[a1]!, a2: a[a2]!, b1: b[b1]! };
    };

    it('keeps every other annotation, and the maps of the other images', () => {
      const h = setUp();
      const before = identities(h);
      const { byImage } = h.state();
      h.actions.loadAnnotations({
        ...byImage,
        [imageId]: { ...byImage[imageId], [a1]: { ...before.a1, label: 'changed' } },
      });
      const after = identities(h);
      expect(after.a1.label).toBe('changed');
      expect(after.a1).not.toBe(before.a1);
      // Spread into a new object, it still holds the same payload.
      expect(after.a1.rawAnnotationData).toBe(before.a1.rawAnnotationData);
      expect(after.a1.geometry).toBe(before.a1.geometry);
      expect(after.a2).toBe(before.a2);
      expect(after.b1).toBe(before.b1);
      expect(after.mapB).toBe(before.mapB);
    });

    it('keeps an image whose map the host copied, and one from an earlier report', () => {
      const h = setUp();
      const before = identities(h);
      const { byImage } = h.state();
      const report = [...Object.values(byImage[imageId]!), ...Object.values(byImage[imageTwo]!)];
      h.actions.deleteAnnotation(a1, imageId);
      // An undo: the annotations of an earlier `onAnnotationsChange`.
      const undone: Record<ImageId, Record<AnnotationId, OsdAnnotation>> = {};
      for (const a of report) (undone[a.imageId] ??= {})[a.id] = a;
      h.actions.loadAnnotations(undone);
      const after = identities(h);
      expect(after.a1).toBe(before.a1);
      expect(after.a2).toBe(before.a2);
      expect(after.mapB).toBe(before.mapB);
    });

    it('takes the order of what is loaded', () => {
      const h = setUp();
      const { byImage } = h.state();
      h.actions.loadAnnotations({
        [imageTwo]: byImage[imageTwo]!,
        [imageId]: Object.fromEntries(Object.entries(byImage[imageId]!).reverse()),
      });
      expect(serialize(h.state()).map((a) => a.id)).toEqual(['b1', 'a2', 'a1']);
    });

    it('does not share an image between two annotators', () => {
      const first = setUp();
      const second = mountProvider();
      second.actions.loadAnnotations(first.state().byImage);
      edit(second);
      expect(Object.keys(first.annotations())).toEqual(['a1', 'a2']);
      expect(first.annotations()[a1]!.label).toBeUndefined();
    });
  });

  it('refuses an object that holds itself, and stays as it was', () => {
    const h = mountProvider();
    h.actions.addAnnotation(polygon('a2'));
    h.actions.addAnnotation(polygon('a3'));
    const before = JSON.stringify(h.state());
    const note: { self?: unknown } = {};
    note.self = note;
    const doc = makeDoc();
    Object.assign(doc[imageId]!['a1']!, { note });
    const good = { id: createAnnotationId('a3'), patch: { label: 'no' } };
    const bad = { id: createAnnotationId('a2'), patch: { label: 'no', note } };
    for (const write of [
      () => h.actions.loadAnnotations(doc),
      () => h.actions.addAnnotation({ ...polygon('a4'), ...{ note } }),
      () => h.actions.updateAnnotation(bad.id, imageId, bad.patch),
      () => h.actions.updateAnnotations(imageId, [good, bad]),
    ]) {
      expect(write).toThrow(/reference to itself/);
      expect(JSON.stringify(h.state())).toBe(before);
    }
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
