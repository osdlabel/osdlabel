// `osdlabel/core` in plain Node: the built file, no DOM, no jsdom. Run by
// `node --test`, not Vitest, whose module runner is not what a host's server uses.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { assertNoDom, importWithPackages } from '../../../../scripts/dom-free-import.mjs';

const { module: core, packages } = await importWithPackages(() => import('osdlabel/core'));

const imageId = core.createImageId('slide-1');
const contextId = core.createAnnotationContextId('review');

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

/** An annotator with one image, and a context allowing one circle. */
function createState() {
  const annotations = core.createInitialAnnotationState();
  const ui = core.createInitialUIState();
  const contexts = core.createInitialContextState();
  core.applyUIAction(ui, {
    type: 'ASSIGN_IMAGE_TO_CELL',
    payload: { cellIndex: 0, imageId },
  });
  core.applyContextAction(contexts, {
    type: 'SET_CONTEXTS',
    payload: [
      { id: contextId, label: 'Review', tools: [{ type: 'circle', maxCount: 1 }] },
      { id: core.createAnnotationContextId('second'), label: 'Second', tools: [] },
    ],
  });
  core.applyContextAction(contexts, { type: 'SET_ACTIVE_CONTEXT', payload: contextId });
  return { annotations, ui, contexts };
}

describe('osdlabel/core in plain Node', () => {
  it('loads only the packages that need no DOM, and Valibot', () => {
    // An exact list, so a new dependency is looked at before it is added here.
    assert.deepEqual(packages, [
      '@osdlabel/annotation',
      '@osdlabel/annotation-context',
      '@osdlabel/decoration',
      '@osdlabel/geometry',
      '@osdlabel/mask',
      '@osdlabel/validation',
      '@osdlabel/viewer-api',
      'osdlabel',
      'valibot',
    ]);
  });

  it('applies actions and computes constraints', () => {
    const { annotations, ui, contexts } = createState();
    const status = () => core.computeConstraintStatus(contexts, annotations, imageId);
    assert.equal(ui.gridAssignments[0], imageId);
    assert.equal(status().circle.enabled, true);

    core.applyAnnotationAction(annotations, { type: 'ADD_ANNOTATION', payload: circle });
    assert.deepEqual(
      core.getAllAnnotationsFlat(annotations).map((a) => a.id),
      [circle.id],
    );
    assert.equal(status().circle.enabled, false);
  });

  it('saves and loads a document, and refuses a bad one', () => {
    const { annotations } = createState();
    core.applyAnnotationAction(annotations, { type: 'ADD_ANNOTATION', payload: circle });

    for (const saved of [core.serialize(annotations), core.serializeDocument(annotations)]) {
      const { byImage } = core.deserialize(JSON.parse(JSON.stringify(saved)));
      assert.deepEqual(byImage[imageId][circle.id].geometry, circle.geometry);
    }
    assert.throws(() => core.deserialize({}), core.SerializationError);
  });

  it('builds a mask annotation and reads its pixels back', () => {
    const buffer = new core.BoundedDenseMaskBuffer({ imageWidth: 100, imageHeight: 80 });
    core.stampCircle(buffer, 20, 20, 5, 1);
    const snapshot = buffer.snapshot();
    const mask = core.createMaskAnnotation(snapshot, { imageId, contextId });
    const decoded = core.decodeCanonical(mask.rawAnnotationData.data);
    assert.ok(core.snapshotPixelCount(snapshot) > 0);
    assert.equal(core.snapshotPixelCount(decoded), core.snapshotPixelCount(snapshot));
    assert.equal(typeof core.cocoRleCodec.encode(snapshot).counts, 'string');
  });

  it('runs decoration providers', () => {
    const decorations = core.createMeasurementProvider({ radius: true })({
      annotations: [circle],
      pixelSpacing: undefined,
      selectedAnnotationId: null,
    });
    assert.deepEqual(
      decorations.map((d) => d.relatedAnnotationIds),
      [[circle.id]],
    );
  });

  it('maps keys to actions', () => {
    const { annotations, ui, contexts } = createState();
    const actions = core.mapKeyEventToActions(
      'c',
      false,
      core.DEFAULT_KEYBOARD_SHORTCUTS,
      { ...ui, activeImageId: imageId, ...contexts },
      core.computeConstraintStatus(contexts, annotations, imageId),
    );
    assert.deepEqual(actions, [{ type: 'SET_ACTIVE_TOOL', payload: 'circle' }]);
  });

  it('defined no DOM along the way', assertNoDom);
});
