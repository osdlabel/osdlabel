import type { FabricObject } from 'fabric';
import {
  MASK_RAW_FORMAT,
  createAnnotationId,
  generateId,
  type AnnotationId,
  type MaskRawAnnotationData,
} from '@osdlabel/annotation';
import type { AnnotationContextId } from '@osdlabel/annotation-context';
import type { AnnotationState, ImageId } from '@osdlabel/viewer-api';
import { MAX_BRUSH_RADIUS, MIN_BRUSH_RADIUS } from '@osdlabel/viewer-api';
import {
  MAX_MASK_CELLS,
  MaskCapacityExceededError,
  decodeCanonicalRaster,
  majorityCoarsen,
  type CoarsenStrategy,
} from '@osdlabel/mask';
import { DEFAULT_MASK_FILL, maskFabricObjectFromCanvas } from '@osdlabel/fabric-annotations';
import type {
  BrushCapacityError,
  BrushStrokeCommit,
  BrushTarget,
  SegmentationBrushToolConfig,
} from '@osdlabel/fabric-annotations';
import { createMaskAnnotation, maskAnnotationFields } from './create-mask-annotation.js';
import { displayBudget } from './display-budget.js';
import { sameMaskPayload } from './mask-object-cache.js';
import type { CoarsenEvent } from './brush-options.js';
import type { OsdAnnotation, OsdFields } from './types.js';

/**
 * Resizing steps proportionally, so the brush feels responsive whether it is
 * 2px or 200px across.
 */
export function nextBrushRadius(current: number, direction: 1 | -1): number {
  const step = Math.max(1, Math.round(current * 0.25));
  return Math.min(MAX_BRUSH_RADIUS, Math.max(MIN_BRUSH_RADIUS, current + step * direction));
}

/** State the brush reads while painting. */
export interface BrushConfigAccessors {
  readonly getBrushRadius: () => number;
  readonly isErasing: () => boolean;
  readonly getImageSize: () => { width: number; height: number } | null;
  readonly getSelectedAnnotationId: () => AnnotationId | null;
  readonly getAnnotationState: () => AnnotationState<OsdFields>;
  readonly getImageId: () => ImageId | undefined;
  /** Active context, so a stroke cannot target a mask from another one. */
  readonly getActiveContextId: () => AnnotationContextId | null;
  readonly getFill?: (() => string) | undefined;
  /**
   * The tint the selected mask is *displayed* in, if the host overrides it
   * (`MaskStyle.selectedFill`). The target of a refining stroke is by
   * definition the selected mask, so the live preview paints in this colour;
   * otherwise it would flash the mask's own tint for the length of the stroke.
   * Display only: it is never recorded on the annotation.
   */
  readonly getSelectedFill?: (() => string | undefined) | undefined;
  /**
   * Cap on the cells one mask's box may hold. Only ever lowers the shared
   * `MAX_MASK_CELLS` ceiling — see {@link BrushOptions.maxCells}.
   */
  readonly maxCells?: number | undefined;
  /**
   * The key bound to the New mask shortcut (`KeyboardShortcutMap.newMask`), so
   * the capacity message can point to it: "Start a separate mask with New
   * mask (n)".
   */
  readonly getNewMaskShortcut?: (() => string) | undefined;
  /**
   * Whether a new mask may be started now — the context is below its limit
   * (`canAddAnnotation(status, 'segmentationBrush')`). The capacity message
   * points to New mask only when it would help: the stroke was refining, and
   * a mask may still be added. Omitted, it is assumed it may.
   */
  readonly canStartNewMask?: (() => boolean) | undefined;
  /**
   * The active context's `ToolConstraint.brush.maxDownsample`, read at each
   * press: how coarse a stroke may make its mask to fit the cap. Omitted or 1,
   * a stroke past the cap is refused.
   */
  readonly getMaxDownsample?: (() => number | undefined) | undefined;
  /** The host's coarsen strategy (`BrushOptions.coarsen`), read at each overflow. */
  readonly getCoarsenStrategy?: (() => CoarsenStrategy | undefined) | undefined;
  /**
   * The host's display budget (`BrushOptions.maxCanvasPixels`), read at each
   * press: a stroke's live preview past it is drawn from a display mip, as
   * the committed mask is, so no preview canvas is larger than a committed
   * mask's.
   */
  readonly getMaxCanvasPixels?: (() => number | undefined) | undefined;
}

/** State mutations the brush triggers. */
export interface BrushConfigDispatchers {
  readonly addAnnotation: (annotation: OsdAnnotation) => void;
  readonly updateAnnotation: (
    id: AnnotationId,
    imageId: ImageId,
    patch: ReturnType<typeof maskAnnotationFields>,
  ) => void;
  readonly deleteAnnotation: (id: AnnotationId, imageId: ImageId) => void;
  readonly setSelectedAnnotation: (id: AnnotationId | null) => void;
  readonly adjustBrushRadius: (direction: 1 | -1) => void;
  /**
   * Called when a stroke would push the mask past {@link
   * BrushConfigAccessors.maxCells}. The stroke is abandoned with the mask
   * unchanged, so this is the only chance to tell the user why nothing
   * happened.
   */
  readonly onCapacityExceeded?: ((error: BrushCapacityError) => void) | undefined;
  /**
   * Hands the cell the committed mask's object, built from the stroke's live
   * preview, before the commit is written — so the rebuild the write triggers
   * shows it without decoding and re-rasterizing the mask (#238). `fill` is
   * the tint override the object was drawn in, `undefined` for the mask's own;
   * the cell keys its cache on it (`MaskObjectCache.seed`).
   */
  readonly seedMaskObject?: ((seed: MaskObjectSeed) => void) | undefined;
  /** Called after a stroke that coarsened its mask is written; see `BrushOptions.onCoarsen`. */
  readonly onCoarsen?: ((event: CoarsenEvent) => void) | undefined;
}

/** A committed mask's object, built from the brush's preview; see `seedMaskObject`. */
export interface MaskObjectSeed {
  readonly annotationId: AnnotationId;
  readonly rawAnnotationData: MaskRawAnnotationData;
  /** The tint override it is drawn in, or `undefined` for the mask's own. */
  readonly fill: string | undefined;
  /** The object's size in canvas pixels, one per cell: known before building it. */
  readonly width: number;
  readonly height: number;
  /**
   * Builds the object from the stroke's preview, cropping it then: `null` if
   * the engine refuses the canvas. Called only by a cache that will keep it,
   * so a mask past the cell's display budget is never cropped.
   */
  readonly object: () => FabricObject | null;
}

/**
 * Builds the brush tool's configuration from framework state, so Solid and
 * React share one implementation of "which mask does this stroke paint into,
 * and what happens when it ends".
 *
 * A stroke refines the selected mask when one is selected on the current
 * image, and otherwise starts a new mask — which is then selected, so the
 * next stroke continues refining it rather than stacking a second annotation.
 */
export function buildSegmentationBrushConfig(
  accessors: BrushConfigAccessors,
  dispatchers: BrushConfigDispatchers,
): SegmentationBrushToolConfig {
  // Clamped *and* validated, not trusted. Clamped because painting above the
  // shared ceiling would produce a mask that cannot be rendered, exported, or
  // re-imported — every one of those paths enforces `MAX_MASK_CELLS`,
  // and the validation schema's copy is a module constant with no per-call
  // override. Validated because `Math.min` passes `NaN` and negatives straight
  // through to the buffer's constructor, which raises a plain `RangeError` —
  // not the `MaskCapacityExceededError` the tool knows to catch — so it escaped
  // into Fabric's dispatch on every pointer-down. The brush radius is screened
  // for the same reason a few lines from here.
  const requested = accessors.maxCells;
  const maxCells =
    requested === undefined || !Number.isFinite(requested) || requested <= 0
      ? undefined
      : Math.min(requested, MAX_MASK_CELLS);

  /** The fill recorded on the mask currently being refined, if any. */
  let targetFill: string | undefined;
  /** The mask the stroke under way refines, as it was at the press. */
  let targetAtPress: {
    readonly id: AnnotationId;
    readonly contextId: AnnotationContextId;
    readonly raw: MaskRawAnnotationData;
  } | null = null;
  /** Whether the stroke under way refines a mask, rather than creating one. */
  let strokeRefines = false;

  /** The selected mask a stroke would refine, or `null` when it would create one. */
  const selectedMask = () => {
    const id = accessors.getSelectedAnnotationId();
    const imageId = accessors.getImageId();
    if (!id || !imageId) return null;

    const annotation = accessors.getAnnotationState().byImage[imageId]?.[id];
    if (!annotation || annotation.rawAnnotationData.format !== MASK_RAW_FORMAT) return null;

    // Selection is global, but a stroke must never reach into a context the
    // user is not working in — that annotation may not even be displayed.
    const activeContextId = accessors.getActiveContextId();
    if (activeContextId && annotation.contextId !== activeContextId) return null;
    return { id, contextId: annotation.contextId, data: annotation.rawAnnotationData.data };
  };

  const resolveTarget = (): BrushTarget | null => {
    targetFill = undefined;
    const selected = selectedMask();
    strokeRefines = selected !== null;
    // Copied, not referenced: every field is a primitive, and a store may
    // hand out a live view of its data.
    targetAtPress = selected && {
      id: selected.id,
      contextId: selected.contextId,
      raw: { format: MASK_RAW_FORMAT, data: { ...selected.data } },
    };
    if (!selected) return null;

    // Remember the mask's own tint; re-encoding without it would silently
    // repaint an imported red mask in the default blue.
    targetFill = selected.data.fill;
    // Handed to the tool so the live preview paints in the colour the mask is
    // currently *shown* in — the host's selected tint if there is one, else the
    // mask's own — instead of flashing the default blue for the stroke.
    const previewFill = accessors.getSelectedFill?.() ?? targetFill;
    return {
      annotationId: selected.id,
      // The same cap the buffer will use, so a mask the host's lowered cap
      // cannot hold is refused here, where it costs one decode, rather than by
      // the buffer after it.
      snapshot: decodeCanonicalRaster(selected.data, { maxCells: maxCells }),
      ...(previewFill !== undefined ? { fill: previewFill } : {}),
    };
  };

  /**
   * Whether a load brought the refined mask back as it was: the same id on
   * the same image, in the same context, with a payload equal field for field.
   * The payload decides every pixel and the tint, and the geometry is computed
   * from it, so neither is compared again; nor is a label, which the commit
   * leaves alone. The one long field, `counts`, is a string comparison.
   */
  const isTargetUnchanged = (): boolean => {
    const imageId = accessors.getImageId();
    if (!targetAtPress || !imageId) return false;
    const now = accessors.getAnnotationState().byImage[imageId]?.[targetAtPress.id];
    return (
      now !== undefined &&
      now.contextId === targetAtPress.contextId &&
      sameMaskPayload(targetAtPress.raw, now.rawAnnotationData)
    );
  };

  const commit = (stroke: BrushStrokeCommit): void => {
    const isEmpty = stroke.snapshot.cells.width === 0 || stroke.snapshot.cells.height === 0;

    if (stroke.annotationId) {
      // Erasing the last pixel would otherwise leave an annotation that renders
      // nothing, cannot be clicked, and still counts against the tool's limit.
      if (isEmpty) {
        dispatchers.deleteAnnotation(stroke.annotationId, stroke.imageId);
        dispatchers.setSelectedAnnotation(null);
        return;
      }
      const fields = maskAnnotationFields(stroke.snapshot, accessors.getFill?.() ?? targetFill);
      seed(stroke, stroke.annotationId, fields.rawAnnotationData);
      dispatchers.updateAnnotation(stroke.annotationId, stroke.imageId, fields);
      reportCoarsening(stroke, stroke.annotationId);
      return;
    }

    // An entirely erased first stroke would produce an empty mask; there is
    // nothing worth creating.
    if (isEmpty) return;

    const fill = accessors.getFill?.();
    const id = createAnnotationId(generateId());
    const annotation = createMaskAnnotation(stroke.snapshot, {
      id,
      imageId: stroke.imageId,
      contextId: stroke.contextId,
      ...(fill !== undefined ? { fill } : {}),
    });
    // Select it so the next stroke refines this mask instead of starting
    // another — and select it *first*. A context's last allowed mask leaves the
    // brush enabled only because that mask is selected; added first, there was
    // a moment at the limit with nothing selected, and a host whose effects run
    // on every write (Solid's do) switched the brush off in it.
    if (annotation.rawAnnotationData.format === MASK_RAW_FORMAT) {
      seed(stroke, id, annotation.rawAnnotationData);
    }
    dispatchers.setSelectedAnnotation(id);
    dispatchers.addAnnotation(annotation);
    reportCoarsening(stroke, id);
  };

  /** Tells the host a written stroke coarsened its mask: only upward, never on re-gridding finer. */
  const reportCoarsening = (stroke: BrushStrokeCommit, annotationId: AnnotationId): void => {
    const to = stroke.snapshot.downsample;
    if (to <= stroke.startDownsample) return;
    dispatchers.onCoarsen?.({
      annotationId,
      imageId: stroke.imageId,
      contextId: stroke.contextId,
      from: stroke.startDownsample,
      to,
    });
  };

  /**
   * Seeds the cell with the stroke's preview, when its tint is the one the
   * cell will draw the mask in: the selected tint the host overrides with, or
   * the mask's own when it overrides none. Anything else, the cell rebuilds.
   */
  const seed = (
    stroke: BrushStrokeCommit,
    annotationId: AnnotationId,
    rawAnnotationData: MaskRawAnnotationData,
  ): void => {
    const preview = stroke.preview;
    if (!preview || !dispatchers.seedMaskObject) return;
    const selectedFill = accessors.getSelectedFill?.();
    const ownFill = rawAnnotationData.data.fill ?? DEFAULT_MASK_FILL;
    let fill: string | undefined;
    if (selectedFill !== undefined) {
      if (preview.fill !== selectedFill) return;
      fill = selectedFill;
    } else if (preview.fill !== ownFill) {
      return;
    }
    const { cells, downsample } = stroke.snapshot;
    dispatchers.seedMaskObject({
      annotationId,
      rawAnnotationData,
      fill,
      width: cells.width,
      height: cells.height,
      object: () => {
        const canvas = preview.crop();
        return canvas ? maskFabricObjectFromCanvas(canvas, cells, downsample, annotationId) : null;
      },
    });
  };

  return {
    getBrushRadius: accessors.getBrushRadius,
    isErasing: accessors.isErasing,
    getImageSize: accessors.getImageSize,
    getTarget: resolveTarget,
    isTargetUnchanged,
    // The same answer as `getTarget`, without decoding: the cursor asks on
    // every pointer move. The payload's box is in image pixels, so the cue
    // can show the grid a press would re-grid the mask to.
    peekTarget: () => {
      const selected = selectedMask();
      if (!selected) return null;
      const { x, y, width, height } = selected.data;
      return { downsample: selected.data.downsample ?? 1, box: { x, y, width, height } };
    },
    onCommit: commit,
    onAdjustRadius: dispatchers.adjustBrushRadius,
    // Both read when the tool needs them, so a host changing either never
    // rebuilds the tool. A missing value means the tool's own default.
    getMaxDownsample: () => accessors.getMaxDownsample?.() ?? 1,
    getCoarsenStrategy: () => accessors.getCoarsenStrategy?.() ?? majorityCoarsen,
    getMaxCanvasPixels: () => displayBudget(accessors.getMaxCanvasPixels?.()),
    ...(accessors.getFill !== undefined ? { getFill: accessors.getFill } : {}),
    ...(maxCells !== undefined ? { maxCells } : {}),
    ...(dispatchers.onCapacityExceeded !== undefined
      ? {
          onCapacityExceeded: withNewMaskAdvice(
            dispatchers.onCapacityExceeded,
            accessors,
            () => strokeRefines,
          ),
        }
      : {}),
  };
}

/**
 * Points a capacity failure at the remedy the brush offers — a separate mask,
 * started with the New mask action — when that remedy works: the stroke was
 * refining a mask (one creating a mask is helped only by a smaller region),
 * and a new mask may still be added (at the limit New mask is disabled).
 * Otherwise, and for errors other than the cell cap, the error is unchanged.
 */
function withNewMaskAdvice(
  report: (error: BrushCapacityError) => void,
  accessors: BrushConfigAccessors,
  strokeRefines: () => boolean,
): (error: BrushCapacityError) => void {
  return (error) => {
    const key = accessors.getNewMaskShortcut?.();
    if (
      !(error instanceof MaskCapacityExceededError) ||
      key === undefined ||
      key === '' ||
      !strokeRefines() ||
      !(accessors.canStartNewMask?.() ?? true)
    ) {
      report(error);
      return;
    }
    // The pointer takes the generic advice's place, and follows any other:
    // the tool's own, naming `maxDownsample`, stays (#243 minor 8).
    const pointer = `Start a separate mask with New mask (${key}).`;
    const generic = MaskCapacityExceededError.DEFAULT_ADVICE;
    const advice = error.advice.endsWith(generic)
      ? error.advice.slice(0, -generic.length) + pointer
      : `${error.advice} ${pointer}`;
    report(
      new MaskCapacityExceededError(
        error.requestedCells,
        error.maxCells,
        error.downsample,
        advice,
        error.cause !== undefined ? { cause: error.cause } : undefined,
      ),
    );
  };
}
