// `@osdlabel/solid/state` in plain Node: the built file, no DOM, no jsdom.
//
// `test:node` runs this file twice. Node resolves solid-js to its server build,
// where a store is a plain object and a memo runs once; with
// `--conditions=browser` it gets the client build, the one a browser runs.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { assertNoDom, importWithPackages } from '../../../../scripts/dom-free-import.mjs';

const { module: state, packages } = await importWithPackages(() => import('@osdlabel/solid/state'));
const core = await import('osdlabel/core');
const { isServer } = await import('solid-js/web');

const imageId = core.createImageId('slide-1');
const contextId = core.createAnnotationContextId('review');

/** The exported stores and actions, outside any component. */
function createStore() {
  const annotation = state.createAnnotationStore();
  const ui = state.createUIStore();
  const context = state.createContextStore();
  const actions = state.createActions(
    annotation.setState,
    ui.setState,
    context.setState,
    context.state,
    ui.state,
    annotation.state,
  );
  actions.setContexts([{ id: contextId, label: 'Review', tools: [{ type: 'rectangle' }] }]);
  actions.setActiveContext(contextId);
  actions.assignImageToCell(0, imageId);
  return {
    actions,
    annotationState: () => annotation.state,
    annotations: () => core.getAllAnnotationsFlat(annotation.state),
    constraintStatus: () => core.computeConstraintStatus(context.state, annotation.state, imageId),
    memoisedStatus: state.createConstraintStatus(context.state, annotation.state, () => imageId),
  };
}

const circle = {
  id: core.createAnnotationId('circle-1'),
  imageId,
  contextId,
  toolType: 'circle',
  geometry: { type: 'circle', center: { x: 50, y: 40 }, radius: 10 },
  rawAnnotationData: {
    format: 'fabric',
    fabricVersion: '7.4.0',
    data: { type: 'Circle', left: 50, top: 40, radius: 10 },
  },
};

describe(`@osdlabel/solid/state in plain Node (solid-js ${isServer ? 'server' : 'client'} build)`, () => {
  it('loads neither OpenSeadragon nor anything new', () => {
    // An exact list, so a new dependency is looked at before it is added here.
    // Fabric is loaded for one action, converting a circle; it needs no DOM for it.
    assert.deepEqual(packages, [
      '@osdlabel/annotation',
      '@osdlabel/annotation-context',
      '@osdlabel/decoration',
      '@osdlabel/fabric-annotations',
      '@osdlabel/geometry',
      '@osdlabel/mask',
      '@osdlabel/solid',
      '@osdlabel/validation',
      '@osdlabel/viewer-api',
      'fabric',
      'osdlabel',
      // What solid-js's server build itself depends on.
      ...(isServer ? ['seroval', 'seroval-plugins'] : []),
      'solid-js',
      'valibot',
    ]);
  });

  it('drives the state through its actions', () => {
    const store = createStore();
    store.actions.loadAnnotations({ [imageId]: { [circle.id]: circle } });
    assert.deepEqual(
      store.annotations().map((a) => a.toolType),
      ['circle'],
    );

    store.actions.convertAnnotation(circle.id, imageId);
    assert.deepEqual(
      store.annotations().map((a) => a.geometry),
      [{ type: 'rectangle', origin: { x: 40, y: 30 }, width: 20, height: 20, rotation: 0 }],
    );
    assert.equal(store.constraintStatus().rectangle.currentCount, 1);
    const [saved] = core.serialize(store.annotationState());
    assert.equal(saved.rawAnnotationData.data.type, 'Rect');

    store.actions.deleteAnnotation(circle.id, imageId);
    assert.deepEqual(store.annotations(), []);
  });

  it('updates createConstraintStatus only in the client build', () => {
    const store = createStore();
    store.memoisedStatus();
    store.actions.loadAnnotations({
      [imageId]: { [circle.id]: { ...circle, toolType: 'rectangle' } },
    });
    assert.equal(store.constraintStatus().rectangle.currentCount, 1);
    assert.equal(store.memoisedStatus().rectangle.currentCount, isServer ? 0 : 1);
  });

  it('defined no DOM along the way', assertNoDom);
});
