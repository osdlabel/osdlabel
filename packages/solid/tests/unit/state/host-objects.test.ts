import { describe, it, expect } from 'vitest';
import { batch, createComponent, createEffect, createRoot, untrack } from 'solid-js';
import { createMutable, createStore, unwrap } from 'solid-js/store';
import { createAnnotationId, type AnnotationId, type ToolType } from '@osdlabel/annotation';
import { createAnnotationContextId, type AnnotationContext } from '@osdlabel/annotation-context';
import { createImageId, type ImageId } from '@osdlabel/viewer-api';
import {
  createAnnotationFromGeometry,
  deserialize,
  serialize,
  type AnnotationPatch,
  type OsdAnnotation,
} from 'osdlabel';
import {
  AnnotatorProvider,
  useAnnotator,
  type AnnotatorProviderProps,
} from '../../../src/state/annotator-context.js';
import { createAnnotatorStore } from '../../../src/state/annotator-store.js';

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

/** A context as a host's store holds it, whose fields its setter can reach. */
interface StoredContext extends Omit<AnnotationContext, 'tools'> {
  tools: { type: ToolType; maxCount: number }[];
}
const makeStored = () => makeContexts() as StoredContext[];

/** What a host keeps, and gives the annotator more than once. */
const hostValues = () => ({
  contexts: makeContexts(),
  displayed: [contextId],
  doc: makeDoc(),
  /** Contexts holding what a store cannot copy, or cannot read in a draft. */
  richContexts: makeContexts().map((c) => ({ ...c, when: new Date(0), tags: new Map([[1, 'x']]) })),
});

/** What an annotator hands its components, and a host-owned store has too. */
type Annotator = Pick<
  ReturnType<typeof useAnnotator>,
  'annotationState' | 'uiState' | 'contextState' | 'constraintStatus' | 'actions'
>;

function mountProvider(props: Omit<AnnotatorProviderProps, 'children'> = {}) {
  let ctx: Annotator | undefined;
  createRoot(() =>
    createComponent(AnnotatorProvider, {
      ...props,
      get children() {
        untrack(() => (ctx = useAnnotator()));
        return null;
      },
    }),
  );
  return harness(ctx!);
}
const harness = (annotator: Annotator) => ({
  annotator,
  actions: annotator.actions,
  state: () => annotator.annotationState,
  annotations: () => annotator.annotationState.byImage[imageId] ?? {},
  contexts: () => annotator.contextState.contexts,
  displayed: () => annotator.contextState.displayedContextIds,
  selected: () => annotator.uiState.selectedAnnotationId,
});
type Harness = ReturnType<typeof harness>;

/** The same of a store the host created and shows nowhere. */
const createHostStore: typeof mountProvider = ({ initialAnnotations } = {}) =>
  harness(createAnnotatorStore({ initialAnnotations }));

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

describe.each([
  ['an annotator', mountProvider],
  ['a store of its own', createHostStore],
])('objects a host passes in to %s', (_kind, mountProvider) => {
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

  // `{ [imageId]: saved[imageId] }` with nothing saved, which type-checks
  // without `noUncheckedIndexedAccess`.
  describe.each([undefined, null])('an entry that is %s', (nothing) => {
    const other = createImageId('img-other');
    const none = nothing as unknown as Record<AnnotationId, OsdAnnotation>;
    const withoutImage = () => ({
      [imageId]: none,
      [other]: { a1: { ...makeDoc()[imageId]!['a1']!, imageId: other } },
    });
    const withoutAnnotation = () => ({ [imageId]: { a1: nothing!, ...makeTwo() } });
    const makeTwo = () => ({ a2: { ...polygon('a2'), createdAt: 'then', updatedAt: 'then' } });
    const ids = (h: Harness) => serialize(h.state()).map((a) => [a.imageId, a.id]);

    it.each([false, true])('is left out by loadAnnotations; image held before: %s', (isHeld) => {
      const h = mountProvider();
      if (isHeld) {
        h.actions.addAnnotation(polygon('a1'));
        h.actions.setSelectedAnnotation(a1);
      }
      h.actions.loadAnnotations(withoutImage());
      expect(Object.keys(h.state().byImage)).toEqual([other]);
      expect(ids(h)).toEqual([[other, 'a1']]);
      h.actions.loadAnnotations(withoutAnnotation());
      expect(ids(h)).toEqual([[imageId, 'a2']]);
      expect(Object.keys(h.annotations())).toEqual(['a2']);
      // The image takes annotations like any other.
      h.actions.loadAnnotations(withoutImage());
      h.actions.addAnnotation(polygon('a3'));
      expect(Object.keys(h.annotations())).toEqual(['a3']);
    });

    it('is left out of initialAnnotations', () => {
      expect(ids(mountProvider({ initialAnnotations: withoutImage() }))).toEqual([[other, 'a1']]);
      expect(ids(mountProvider({ initialAnnotations: withoutAnnotation() }))).toEqual([
        [imageId, 'a2'],
      ]);
    });

    it('deselects an annotation that is not loaded', () => {
      const h = mountProvider();
      h.actions.addAnnotation(polygon('a1'));
      h.actions.setSelectedAnnotation(a1);
      h.actions.loadAnnotations(withoutAnnotation());
      expect(h.selected()).toBeNull();
    });

    it('is an empty patch, and no displayed contexts, but not contexts', () => {
      const h = mountProvider({ initialAnnotations: makeDoc() });
      const patch = nothing as unknown as AnnotationPatch;
      h.actions.updateAnnotation(a1, imageId, patch);
      expect(h.annotations()[a1]!.updatedAt).not.toBe('then');
      h.actions.updateAnnotations(imageId, [{ id: a1, patch }]);
      expect(h.state().changeCounter).toBe(3);
      expect(h.annotations()[a1]).toMatchObject({ id: 'a1', geometry: polygon('a1').geometry });

      h.actions.setContexts(makeContexts());
      h.actions.setDisplayedContexts([contextId]);
      h.actions.setDisplayedContexts(nothing as unknown as [typeof contextId]);
      expect(h.displayed() ?? []).toEqual([]);
      expect(() => h.actions.setContexts(nothing as unknown as AnnotationContext[])).toThrow(
        /contexts to set are (undefined|null), not an array/,
      );
      expect(h.contexts()).toEqual(makeContexts());
    });
  });

  // `{ a1: isShown && annotation }`, say.
  it.each([false, 0, 'text'])('leaves out an image or an annotation that is %s', (entry) => {
    const other = createImageId('img-other');
    const doc = {
      [imageId]: { ...makeDoc()[imageId], a2: entry },
      [other]: entry,
    } as unknown as ReturnType<typeof makeDoc>;
    const loaded = mountProvider();
    loaded.actions.loadAnnotations(doc);
    for (const h of [loaded, mountProvider({ initialAnnotations: doc })]) {
      expect(Object.keys(h.state().byImage)).toEqual([imageId]);
      expect(Object.keys(h.annotations())).toEqual(['a1']);
    }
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

  // On `main` a store kept the very object it was given, so giving it again was
  // no change. Hosts rely on that in effects that run again on a change.
  describe('given again', () => {
    /** What a write changes: by identity, and in the change counter. */
    const watch = (h: Harness) => {
      const parts = () => ({
        contexts: h.contexts(),
        displayed: h.displayed(),
        image: h.state().byImage[imageId],
        annotation: h.annotations()[a1],
        payload: h.annotations()[a1]?.rawAnnotationData,
        counter: h.state().changeCounter,
      });
      const before = parts();
      return () => {
        const after = parts();
        return (Object.keys(after) as (keyof typeof after)[]).filter(
          (key) => after[key] !== before[key],
        );
      };
    };
    const polygonData = () =>
      JSON.parse(JSON.stringify(polygon('a1'))) as ReturnType<typeof polygon>;
    const same = <T>(value: T) => [value, JSON.parse(JSON.stringify(value)) as T] as const;

    it('contexts and displayed contexts change nothing, as the same or an equal array', () => {
      const h = mountProvider();
      const [contexts, equal] = same(makeContexts());
      const [displayed, equalDisplayed] = same([contextId]);
      h.actions.setContexts(contexts);
      h.actions.setDisplayedContexts(displayed);
      const changed = watch(h);
      h.actions.setContexts(contexts);
      h.actions.setContexts(equal);
      h.actions.setContexts(h.contexts());
      h.actions.setDisplayedContexts(displayed);
      h.actions.setDisplayedContexts(equalDisplayed);
      h.actions.setDisplayedContexts(h.displayed());
      expect(changed()).toEqual([]);

      // Still a change: another value, at any depth, or another order.
      h.actions.setContexts([{ ...contexts[0]!, tools: [{ type: 'polyline', maxCount: 6 }] }]);
      expect(h.contexts()[0]!.tools[0]!.maxCount).toBe(6);
      const two = [contexts[0]!, { ...contexts[0]!, id: createAnnotationContextId('ctx-2') }];
      h.actions.setContexts(two);
      h.actions.setContexts([...two].reverse());
      expect(h.contexts().map((c) => c.id)).toEqual(['ctx-2', contextId]);
      // The host changed its array in place and gives it again.
      contexts.push(two[1]!);
      h.actions.setContexts(contexts);
      expect(h.contexts()).toHaveLength(2);
    });

    it('a document counts as a load, and replaces nothing', () => {
      const h = mountProvider();
      const [doc, equal] = same(makeDoc());
      h.actions.loadAnnotations(doc);
      let changed = watch(h);
      h.actions.loadAnnotations(doc);
      expect(changed()).toEqual(['counter']);
      changed = watch(h);
      h.actions.loadAnnotations(equal);
      expect(changed()).toEqual(['counter']);

      // The user's edit is undone by loading the document again.
      h.actions.updateAnnotation(a1, imageId, { label: 'edited' });
      h.actions.loadAnnotations(doc);
      expect(h.annotations()).toEqual(makeDoc()[imageId]);
    });

    it('an annotation or a patch is written again, with the payload it had', () => {
      const h = mountProvider();
      const annotation = polygonData();
      h.actions.addAnnotation(annotation);
      let changed = watch(h);
      h.actions.addAnnotation(annotation);
      expect(changed()).not.toContain('payload');
      expect(changed()).toContain('counter');

      const { geometry, rawAnnotationData } = annotation;
      changed = watch(h);
      h.actions.updateAnnotation(a1, imageId, { geometry, rawAnnotationData });
      expect(changed()).not.toContain('payload');
      expect(changed()).toContain('counter');
    });

    it.each<[string, (ctx: Annotator, values: ReturnType<typeof hostValues>) => void]>([
      [
        'contexts, to set them',
        ({ contextState, actions }, { contexts }) => {
          void contextState.contexts.length;
          actions.setContexts(contexts);
        },
      ],
      [
        'contexts, to set ones with a Date and a Map',
        ({ contextState, actions }, { richContexts }) => {
          void contextState.contexts.length;
          actions.setContexts(richContexts);
        },
      ],
      [
        'displayedContextIds, to set them',
        ({ contextState, actions }, { displayed }) => {
          void contextState.displayedContextIds.length;
          actions.setDisplayedContexts(displayed);
        },
      ],
      [
        'constraintStatus(), to set the contexts',
        ({ constraintStatus, actions }, { contexts }) => {
          void constraintStatus();
          actions.setContexts(contexts);
        },
      ],
      [
        'the annotations of an image, to load a document',
        ({ annotationState, actions }, { doc }) => {
          void annotationState.byImage[imageId];
          actions.loadAnnotations(doc);
        },
      ],
    ])('settles in an effect that reads %s', (_name, effect) => {
      const values = hostValues();
      const { annotator } = mountProvider();
      let runs = 0;
      createRoot(() => {
        createEffect(() => {
          runs += 1;
          // Without this a regression would hang the test.
          if (runs < 10) effect(annotator, values);
        });
      });
      expect(runs).toBe(2);
    });
  });

  // A host may put more in a context or an annotation than osdlabel knows of.
  describe('holding more than plain objects and arrays', () => {
    class Host {
      value = 1;
    }
    const contextWith = (note: unknown): AnnotationContext =>
      Object.assign(makeContexts()[0]!, { note });
    const noteOf = (target: unknown) => (target as { note: unknown }).note;

    it.each<[string, () => unknown]>([
      ['a Map', () => new Map([['k', { x: 1 }]])],
      ['a Set', () => new Set(['x'])],
      ['a Date', () => new Date(0)],
      ['a class instance', () => new Host()],
    ])('the same contexts with %s inside are no change', (_name, make) => {
      const contexts = [contextWith(make())];
      const h = mountProvider();
      h.actions.setContexts(contexts);
      const before = h.contexts();
      h.actions.setContexts(contexts);
      expect(h.contexts()).toBe(before);
      expect(noteOf(h.contexts()[0])).toEqual(make());
    });

    it('a Map changed in place is applied', () => {
      const map = new Map([['k', 1]]);
      const contexts = [contextWith(map)];
      const h = mountProvider();
      h.actions.setContexts(contexts);
      map.set('k', 2);
      expect(noteOf(h.contexts()[0])).toEqual(new Map([['k', 1]]));
      h.actions.setContexts(contexts);
      expect(noteOf(h.contexts()[0])).toEqual(new Map([['k', 2]]));
    });

    it('a context that is an instance, changed in place, is a change in a new array', () => {
      // An instance is not copied, so there is nothing to compare it with.
      const instance = Object.assign(new Host(), makeContexts()[0]!);
      const h = mountProvider();
      h.actions.setContexts([instance]);
      const before = h.contexts();
      Object.assign(instance, { label: 'changed' });
      h.actions.setContexts([instance]);
      expect(h.contexts()).not.toBe(before);
      expect(h.contexts()[0]!.label).toBe('changed');
    });

    it('a geometry that is an instance, changed in place, is a change in a new document', () => {
      const geometry = Object.assign(new Host(), { type: 'point', position: { x: 1, y: 1 } });
      const annotation = Object.assign(makeDoc()[imageId]!['a1']!, { geometry });
      const other = createImageId('img-other');
      const make = () => ({ ...makeDoc(), [other]: { a1: annotation } });
      const doc = make();
      const h = mountProvider();
      h.actions.loadAnnotations(doc);
      const before = h.state().byImage;
      const [image, plain] = [before[other], before[imageId]];
      h.actions.loadAnnotations(doc);
      expect(h.state().byImage[other]).toBe(image);
      geometry.position = { x: 2, y: 2 };
      h.actions.loadAnnotations(make());
      expect(h.state().byImage[other]).not.toBe(image);
      expect(h.state().byImage[other]![a1]!.geometry).toMatchObject({ position: { x: 2, y: 2 } });
      expect(h.state().byImage[imageId]).toBe(plain);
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

  // On `main` the annotator held the objects behind a host's store, so a write
  // the host made there was a write to the annotator. For contexts, which no
  // action changes in place, it still does. Solid only: a React host replaces
  // its state, and there is no store to hold.
  describe('contexts a host keeps in a Solid store', () => {
    const limit = (h: Harness) => h.contexts()[0]!.tools[0]!.maxCount;
    const setUp = () => {
      const [store, setStore] = createStore({ contexts: makeStored() });
      const h = mountProvider();
      h.actions.assignImageToCell(0, imageId);
      const setLimit = (maxCount: number) => setStore('contexts', 0, 'tools', 0, { maxCount });
      return { store, setStore, setLimit, h };
    };
    /** `fn` in an effect of the host's, and how often that ran. */
    const inEffect = (fn: () => void) => {
      const effect = { runs: 0 };
      createRoot(() =>
        createEffect(() => {
          effect.runs += 1;
          fn();
        }),
      );
      return effect;
    };

    // Solid marks an object when it is first read through its store, and there
    // is nothing else to tell it by. So the guide says to pass what was read.
    it('cannot recognise one that was never read through the store', () => {
      const original = makeStored();
      const [store, setStore] = createStore({ contexts: original });
      const h = mountProvider();
      h.actions.setContexts(original);
      setStore('contexts', 0, 'tools', 0, { maxCount: 1 });
      expect(limit(h)).toBe(5);
      h.actions.setContexts(store.contexts);
      expect(limit(h)).toBe(1);
    });

    it.each<[string, (contexts: AnnotationContext[]) => AnnotationContext[]]>([
      ['as they are', (contexts) => contexts],
      ['in an array of their own', (contexts) => [...contexts]],
      ['unwrapped', (contexts) => unwrap(contexts)],
      ['spread, with a field replaced', ([first]) => [{ ...first!, label: 'Mine' }]],
    ])('follows a write into one, passed %s, and runs no effect again', (_name, pass) => {
      const { store, setLimit, h } = setUp();
      const effect = inEffect(() => {
        h.actions.setContexts(pass(store.contexts));
        h.actions.setActiveContext(contextId);
      });
      h.actions.addAnnotation(polygon('a1'));
      expect(h.annotator.constraintStatus().polyline).toMatchObject({ enabled: true });
      setLimit(1);
      expect(limit(h)).toBe(1);
      expect(h.annotator.constraintStatus().polyline).toMatchObject({ enabled: false });
      // At once, inside a batch too.
      batch(() => {
        setLimit(2);
        expect(limit(h)).toBe(2);
        expect(h.annotator.constraintStatus().polyline).toMatchObject({ enabled: true });
      });
      expect(effect.runs).toBe(1);
    });

    it('follows them when set outside an effect, and from a mutable store', () => {
      const { store, setLimit, h } = setUp();
      h.actions.setContexts(store.contexts);
      setLimit(1);
      expect(limit(h)).toBe(1);
      const mutable = createMutable({ contexts: makeStored() });
      h.actions.setContexts(mutable.contexts);
      mutable.contexts[0]!.tools[0]!.maxCount = 9;
      expect(limit(h)).toBe(9);
    });

    it('follows a context added, and contexts replaced by equal ones', () => {
      const { store, setStore, setLimit, h } = setUp();
      const effect = inEffect(() => h.actions.setContexts(store.contexts));
      setStore('contexts', 1, { ...makeStored()[0]!, id: createAnnotationContextId('ctx-2') });
      expect(h.contexts().map((c) => c.id)).toEqual([contextId, 'ctx-2']);
      expect(effect.runs).toBe(1);

      setStore('contexts', makeStored());
      expect(effect.runs).toBe(2);
      expect(h.contexts()).toHaveLength(1);
      setLimit(1);
      expect(limit(h)).toBe(1);
    });

    it('leaves alone what else the effect did', () => {
      const { store, setLimit, h } = setUp();
      const doc = makeDoc();
      const effect = inEffect(() => {
        h.actions.setContexts(store.contexts);
        h.actions.setActiveContext(contextId);
        h.actions.loadAnnotations(doc);
      });
      h.actions.addAnnotation(polygon('a2'));
      h.actions.setActiveContext(null);
      setLimit(1);
      expect(limit(h)).toBe(1);
      expect(effect.runs).toBe(1);
      expect(Object.keys(h.annotations())).toEqual(['a1', 'a2']);
      expect(h.annotator.contextState.activeContextId).toBeNull();
    });

    it('changes nothing when given them again, and stops following for equal plain ones', () => {
      const { store, setLimit, h } = setUp();
      h.actions.setContexts([...store.contexts]);
      const held = h.contexts();
      h.actions.setContexts([...store.contexts]);
      h.actions.setContexts([...h.contexts()]);
      expect(h.contexts()).toBe(held);

      const plain = makeContexts();
      h.actions.setContexts(plain);
      expect(h.contexts()).not.toBe(held);
      setLimit(1);
      expect(limit(h)).toBe(5);
      expectUntouched(plain);
    });

    it('follows displayed contexts too', () => {
      const other = createAnnotationContextId('ctx-2');
      const [store, setStore] = createStore({ ids: [contextId] });
      const h = mountProvider();
      const effect = inEffect(() => h.actions.setDisplayedContexts(store.ids));
      setStore('ids', 1, other);
      expect(h.displayed()).toEqual([contextId, other]);
      setStore('ids', 0, other);
      expect(h.displayed()).toEqual([other, other]);
      expect(effect.runs).toBe(1);
    });

    it('takes one that holds itself, as a store may', () => {
      const { store, setStore, h } = setUp();
      setStore('contexts', 0, { self: store.contexts[0] } as Partial<StoredContext>);
      h.actions.setContexts([...store.contexts]);
      const held = h.contexts();
      h.actions.setContexts([...store.contexts]);
      expect(h.contexts()).toBe(held);
    });
  });

  // Not so for annotations: the user edits those, and the two would write into
  // each other. The guide tells a host what to do instead.
  describe('a document a host keeps in a Solid store', () => {
    const labels = (h: Harness) => Object.values(h.annotations()).map((a) => [a.id, a.label]);

    it('is copied: a write into it does not reach the annotator, nor an edit the store', () => {
      const [store, setStore] = createStore({ doc: makeDoc() });
      const h = mountProvider();
      createRoot(() => createEffect(() => h.actions.loadAnnotations(store.doc)));
      h.actions.addAnnotation(polygon('a2'));
      setStore('doc', imageId, 'a1', { label: 'host' });
      expect(labels(h)).toEqual([
        ['a1', undefined],
        ['a2', undefined],
      ]);
      expect(Object.keys(store.doc[imageId]!)).toEqual(['a1']);
    });

    it('reaches it through an action, which keeps the edits of the user', () => {
      const h = mountProvider({ initialAnnotations: makeDoc() });
      h.actions.addAnnotation(polygon('a2'));
      h.actions.updateAnnotation(a1, imageId, { label: 'host' });
      expect(labels(h)).toEqual([
        ['a1', 'host'],
        ['a2', undefined],
      ]);
    });

    /** The user draws `u1`; then the host replaces its contexts. */
    const drawThenReplaceContexts = (load: (h: Harness, store: HostStore) => void) => {
      const [store, setStore] = createStore({ contexts: makeStored(), doc: makeDoc() });
      const h = mountProvider();
      createRoot(() => load(h, store));
      h.actions.addAnnotation(polygon('u1'));
      const [first] = makeStored();
      setStore('contexts', [{ ...first!, label: 'New' }]);
      expect(h.contexts()[0]!.label).toBe('New');
      return Object.keys(h.annotations());
    };
    interface HostStore {
      readonly contexts: AnnotationContext[];
      readonly doc: ReturnType<typeof makeDoc>;
    }

    it('keeps the edits of the user when an effect of its own loads it, as the guide says', () => {
      const ids = drawThenReplaceContexts(({ actions }, store) => {
        createEffect(() => {
          actions.setContexts(store.contexts);
          actions.setActiveContext(store.contexts[0]!.id);
        });
        createEffect(() => actions.loadAnnotations(store.doc));
      });
      expect(ids).toEqual(['a1', 'u1']);
    });

    it('drops them when the effect that loads it runs again for something else', () => {
      const ids = drawThenReplaceContexts(({ actions }, store) => {
        createEffect(() => {
          actions.setContexts(store.contexts);
          actions.loadAnnotations(store.doc);
        });
      });
      expect(ids).toEqual(['a1']);
    });

    it('shares an annotation that came from the annotator and that the host stored', () => {
      const h = mountProvider({ initialAnnotations: makeDoc() });
      const [store, setStore] = createStore({ list: Object.values(h.annotations()) });
      setStore('list', 0, { label: 'host' });
      expect(store.list).toHaveLength(1);
      expect(labels(h)).toEqual([['a1', 'host']]);
    });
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
