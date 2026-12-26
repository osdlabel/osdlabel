import { describe, expect, it } from 'vitest';
import type { AnnotationId } from '@osdlabel/annotation';
import type { AnnotationContext, AnnotationContextId } from '@osdlabel/annotation-context';
import type { AnnotationState, ImageId } from '@osdlabel/viewer-api';
import {
  applyAnnotationAction,
  applyContextAction,
  type AnnotationAction,
  type ContextAction,
} from '../../src/actions.js';
import { createAnnotationFromGeometry } from '../../src/create-annotation.js';
import {
  createInitialAnnotationState,
  createInitialContextState,
} from '../../src/initial-state.js';
import { writeAnnotations, writeContexts } from '../../src/state-writes.js';
import type { OsdAnnotation, OsdFields } from '../../src/types.js';

/*
 * What the writes keep of what a state holds, without a framework: the draft is
 * the state itself, as the object behind Solid's store is. The bindings' own
 * suites (`state/host-objects`) run the same rules through their stores.
 */

const one = 'img-1' as ImageId;
const two = 'img-2' as ImageId;
const contextId = 'ctx-1' as AnnotationContextId;
const a1 = 'a1' as AnnotationId;

const annotation = (id: string, imageId = one): OsdAnnotation => ({
  ...createAnnotationFromGeometry(
    { type: 'point', position: { x: 1, y: 2 } },
    { id: id as AnnotationId, imageId, contextId, toolType: 'point' },
  ),
  createdAt: 'then',
  updatedAt: 'then',
});
type ByImage = AnnotationState<OsdFields>['byImage'];
/** Each time new objects that are equal. */
const makeDoc = (): ByImage => {
  const doc: Record<string, Record<string, OsdAnnotation>> = {
    [one]: { a1: annotation('a1'), a2: annotation('a2') },
    [two]: { b1: annotation('b1', two) },
  };
  return doc;
};
const contexts = (): AnnotationContext[] => [
  { id: contextId, label: 'One', tools: [{ type: 'point', maxCount: 3 }] },
];
/** A value the copy passes on as it is. */
class Host {
  value = 1;
}
/** `target` with a field of the host's own. */
const withNote = <T extends object>(target: T, note: unknown): T => ({ ...target, note });

describe('writeContexts', () => {
  const setUp = () => {
    const state = createInitialContextState();
    const write = (action: ContextAction) => writeContexts(state, action, { base: state });
    return {
      state,
      setContexts: (payload: AnnotationContext[]) => write({ type: 'SET_CONTEXTS', payload }),
      setDisplayed: (payload: AnnotationContextId[]) =>
        write({ type: 'SET_DISPLAYED_CONTEXTS', payload }),
    };
  };

  it('keeps what is held for an equal array, and replaces it for any other', () => {
    const { state, setContexts, setDisplayed } = setUp();
    const given = contexts();
    setContexts(given);
    setDisplayed([contextId]);
    const { contexts: held, displayedContextIds: heldIds } = state;
    expect(held).not.toBe(given);
    setContexts(given);
    setContexts(contexts());
    setContexts(held);
    setDisplayed([contextId]);
    expect(state.contexts).toBe(held);
    expect(state.displayedContextIds).toBe(heldIds);

    setContexts([{ ...given[0]!, label: 'Two' }]);
    expect(state.contexts[0]!.label).toBe('Two');
    setDisplayed([]);
    expect(state.displayedContextIds).toEqual([]);
  });

  it('applies a change made in place to an array given before', () => {
    const { state, setContexts } = setUp();
    const given = contexts();
    setContexts(given);
    given.push({ ...given[0]!, id: 'ctx-2' as AnnotationContextId });
    setContexts(given);
    expect(state.contexts).toHaveLength(2);
  });

  it('with something not copied inside, keeps what is held only for the same array', () => {
    const { state, setContexts } = setUp();
    const note = new Host();
    const given = [withNote(contexts()[0]!, note)];
    setContexts(given);
    const held = state.contexts;
    setContexts(given);
    expect(state.contexts).toBe(held);

    note.value = 2;
    setContexts([withNote(contexts()[0]!, note)]);
    expect(state.contexts).not.toBe(held);
    // The first array is no longer the one the state was set from.
    const second = state.contexts;
    setContexts(given);
    expect(state.contexts).not.toBe(second);
  });

  it('gives a store that passes no base the same copy for the same array', () => {
    const state = createInitialContextState();
    const given = contexts();
    applyContextAction(state, { type: 'SET_CONTEXTS', payload: given });
    const held = state.contexts;
    applyContextAction(state, { type: 'SET_CONTEXTS', payload: given });
    expect(state.contexts).toBe(held);
    given[0] = { ...given[0]!, label: 'Two' };
    applyContextAction(state, { type: 'SET_CONTEXTS', payload: given });
    expect(state.contexts[0]!.label).toBe('Two');
  });
});

describe('writeContexts, for what a store of the framework owns', () => {
  const setUp = () => {
    const state = createInitialContextState();
    /** Stands for the mark a framework's store leaves on an object. */
    const owned = new WeakSet<object>();
    const own = <T extends object>(value: T): T => {
      owned.add(value);
      return value;
    };
    const setContexts = (payload: AnnotationContext[]) =>
      writeContexts(
        state,
        { type: 'SET_CONTEXTS', payload },
        { base: state, isStoreOwned: (value) => owned.has(value) },
      );
    return { state, own, setContexts };
  };

  it('holds the object itself, at the top or inside a copy', () => {
    const { state, own, setContexts } = setUp();
    const all = own(contexts());
    setContexts(all);
    expect(state.contexts).toBe(all);
    const one = own(contexts()[0]!);
    const given = [one, contexts()[0]!];
    setContexts(given);
    expect(state.contexts).not.toBe(given);
    expect(state.contexts[0]).toBe(one);
    expect(state.contexts[1]).not.toBe(given[1]);
  });

  it('is equal to itself alone, either way round', () => {
    const { state, own, setContexts } = setUp();
    const one = own(contexts()[0]!);
    setContexts([one]);
    const held = state.contexts;
    setContexts([one]);
    expect(state.contexts).toBe(held);
    const twin = own(contexts()[0]!);
    setContexts([twin]);
    expect(state.contexts[0]).toBe(twin);
    setContexts(contexts());
    expect(state.contexts[0]).not.toBe(twin);
    expect(state.contexts).toEqual(contexts());
    setContexts([twin]);
    expect(state.contexts[0]).toBe(twin);
  });

  it('may hold itself, and may hold something that was not copied', () => {
    const { state, own, setContexts } = setUp();
    const one = own(contexts()[0]!);
    Object.assign(one, { self: one });
    setContexts([one]);
    const held = state.contexts;
    setContexts([one]);
    expect(state.contexts).toBe(held);
    // Which may have changed in place, so another array is a change.
    Object.assign(one, { note: new Host() });
    setContexts([one]);
    expect(state.contexts).not.toBe(held);
  });
});

describe('writeAnnotations', () => {
  const setUp = (doc = makeDoc()) => {
    const state = createInitialAnnotationState();
    const write = (action: AnnotationAction) => writeAnnotations(state, action, { base: state });
    const load = (payload: ByImage) => write({ type: 'LOAD_ANNOTATIONS', payload });
    load(doc);
    /** What the state holds now; the state itself is changed in place. */
    const held = () => ({
      one: state.byImage[one]!,
      two: state.byImage[two]!,
      a1: state.byImage[one]!['a1' as AnnotationId]!,
      a2: state.byImage[one]!['a2' as AnnotationId]!,
    });
    return { state, write, load, held };
  };

  it('keeps everything for an equal document, and counts the load', () => {
    const doc = makeDoc();
    const { state, load, held } = setUp(doc);
    const before = held();
    for (const payload of [doc, makeDoc(), { ...state.byImage }]) load(payload);
    expect(held()).toEqual(before);
    for (const key of ['one', 'two', 'a1', 'a2'] as const) expect(held()[key]).toBe(before[key]);
    expect(state.changeCounter).toBe(4);
  });

  it('replaces the annotation that differs, and lends it the fields that do not', () => {
    const { load, held } = setUp();
    const before = held();
    const doc = makeDoc();
    doc[one]![a1] = { ...doc[one]![a1]!, label: 'changed' };
    load(doc);
    const after = held();
    expect(after.a1).toMatchObject({ label: 'changed' });
    expect(after.a1.rawAnnotationData).toBe(before.a1.rawAnnotationData);
    expect(after.a1.geometry).toBe(before.a1.geometry);
    expect(after.one).not.toBe(before.one);
    expect(after.a2).toBe(before.a2);
    expect(after.two).toBe(before.two);
  });

  it('keeps the payload when an annotation is added or updated with an equal one', () => {
    const { write, held } = setUp();
    const { rawAnnotationData } = held().a1;
    write({ type: 'ADD_ANNOTATION', payload: annotation('a1') });
    expect(held().a1.rawAnnotationData).toBe(rawAnnotationData);
    const patch = { rawAnnotationData: annotation('a1').rawAnnotationData };
    write({ type: 'UPDATE_ANNOTATION', payload: { id: a1, imageId: one, patch } });
    expect(held().a1.rawAnnotationData).toBe(rawAnnotationData);
  });

  it('with something not copied inside, keeps an image only for the same document', () => {
    const note = new Host();
    const make = (): ByImage => {
      const doc = makeDoc();
      doc[one]![a1] = withNote(doc[one]![a1]!, { note });
      return doc;
    };
    const doc = make();
    const { state, load, held } = setUp(doc);
    const before = held();
    load(doc);
    expect(held().one).toBe(before.one);

    note.value = 2;
    load(make());
    expect(held().one).not.toBe(before.one);
    expect(held().a1).not.toBe(before.a1);
    // Everything else is plain data, and equal.
    expect(held().a2).toBe(before.a2);
    expect(held().two).toBe(before.two);

    // The state's own annotation is kept, but its image counts as changed.
    const second = held();
    load({ ...state.byImage, [one]: { ...second.one } });
    expect(held().a1).toBe(second.a1);
    expect(held().one).not.toBe(second.one);
  });

  it('sees that an annotation holds something not copied after an update', () => {
    const { state, write, load, held } = setUp();
    write({
      type: 'UPDATE_ANNOTATION',
      payload: { id: a1, imageId: one, patch: withNote({}, new Host()) },
    });
    write({
      type: 'UPDATE_ANNOTATION',
      payload: { id: a1, imageId: one, patch: { label: 'x' } },
    });
    const before = held();
    load({ ...state.byImage, [one]: { ...before.one } });
    expect(held().one).not.toBe(before.one);
  });

  it.each([undefined, null, false, 0, 'x'])(
    'leaves out an image or an annotation that is %s',
    (nothing) => {
      const { state, load, held } = setUp();
      const before = held();
      const nested = { ...before.one, [a1]: nothing } as unknown as ByImage[ImageId];
      load({ ...state.byImage, [one]: nested });
      expect(Object.keys(state.byImage[one]!)).toEqual(['a2']);
      expect(state.byImage[two]).toBe(before.two);
      load({ ...state.byImage, [one]: nothing as unknown as ByImage[ImageId] });
      expect(Object.keys(state.byImage)).toEqual([two]);
      // Nothing was left out of what is held, so nothing changed.
      const { byImage } = state;
      load({ ...byImage, [one]: nothing as unknown as ByImage[ImageId] });
      expect(state.byImage[two]).toBe(before.two);
      expect(() => load(nothing as unknown as ByImage)).toThrow(/annotations to load are/);
    },
  );

  it('copies through the public reducer as well', () => {
    const state = createInitialAnnotationState();
    const doc = makeDoc();
    applyAnnotationAction(state, { type: 'LOAD_ANNOTATIONS', payload: doc });
    expect(state.byImage).toEqual(doc);
    expect(state.byImage[one]).not.toBe(doc[one]);
    expect(state.byImage[one]![a1]!.geometry).not.toBe(doc[one]![a1]!.geometry);
    expect(Object.getPrototypeOf(state.byImage)).toBeNull();
    applyAnnotationAction(state, {
      type: 'DELETE_ANNOTATION',
      payload: { id: a1, imageId: one },
    });
    expect(Object.keys(doc[one]!)).toEqual(['a1', 'a2']);
  });
});
