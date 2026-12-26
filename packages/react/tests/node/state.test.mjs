// `@osdlabel/react/state` in plain Node: the built file, no DOM, no jsdom.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { assertNoDom, importWithPackages } from '../../../../scripts/dom-free-import.mjs';

const { module: state, packages } = await importWithPackages(() => import('@osdlabel/react/state'));
const core = await import('osdlabel/core');

const imageId = core.createImageId('slide-1');
const contextId = core.createAnnotationContextId('review');

/** The exported reducers and actions, wired to plain variables. */
function createStore() {
  let annotationState = core.createInitialAnnotationState();
  let uiState = core.createInitialUIState();
  let contextState = core.createInitialContextState();
  const actions = state.createActions(
    (action) => (annotationState = state.annotationReducer(annotationState, action)),
    (action) => (uiState = state.uiReducer(uiState, action)),
    (action) => (contextState = state.contextReducer(contextState, action)),
    () => contextState,
    () => uiState,
    () => annotationState,
  );
  actions.setContexts([{ id: contextId, label: 'Review', tools: [{ type: 'rectangle' }] }]);
  actions.setActiveContext(contextId);
  actions.assignImageToCell(0, imageId);
  return {
    actions,
    annotationState: () => annotationState,
    annotations: () => core.getAllAnnotationsFlat(annotationState),
    constraintStatus: () => core.computeConstraintStatus(contextState, annotationState, imageId),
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

describe('@osdlabel/react/state in plain Node', () => {
  it('imports without OpenSeadragon', () => {
    // Fabric is loaded, for one action, converting a circle; it needs no DOM for it.
    assert.ok(packages.includes('@osdlabel/react'));
    assert.ok(!packages.includes('openseadragon'));
    assert.ok(!packages.includes('@osdlabel/fabric-osd'));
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

  it('makes a store a host test can use with no viewer', () => {
    const store = state.createAnnotatorStore({
      initialAnnotations: { [imageId]: { [circle.id]: circle } },
      getInitialCellTransform: () => ({ rotation: 90 }),
    });
    assert.ok(Object.values(store.getConstraintStatus()).every((tool) => !tool.enabled));
    store.actions.setContexts([
      { id: contextId, label: 'Review', tools: [{ type: 'rectangle', maxCount: 1 }] },
    ]);
    store.actions.setActiveContext(contextId);
    store.actions.assignImageToCell(0, imageId);
    assert.equal(store.getSnapshot().uiState.cellTransforms[0].rotation, 90);
    assert.deepEqual(store.getConstraintStatus().rectangle, {
      enabled: true,
      currentCount: 0,
      maxCount: 1,
    });

    store.actions.convertAnnotation(circle.id, imageId);
    assert.deepEqual(store.getConstraintStatus().rectangle, {
      enabled: false,
      currentCount: 1,
      maxCount: 1,
    });
    const [saved] = core.serialize(store.getSnapshot().annotationState);
    assert.equal(saved.toolType, 'rectangle');
    assert.equal(saved.id, circle.id);
  });

  it('defined no DOM along the way', assertNoDom);
});
