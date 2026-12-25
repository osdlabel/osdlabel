import type { AnnotationId, ToolType } from '@osdlabel/annotation';
import type {
  AnnotationState,
  CellTransform,
  ImageId,
  UIState,
  ViewerControlId,
} from '@osdlabel/viewer-api';
import { MAX_BRUSH_RADIUS, MIN_BRUSH_RADIUS } from '@osdlabel/viewer-api';
import { DEFAULT_CELL_TRANSFORM } from '@osdlabel/viewer-api';
import type {
  AnnotationContext,
  AnnotationContextId,
  ContextState,
} from '@osdlabel/annotation-context';
import { isContextScopedToImage } from '@osdlabel/annotation-context';
import type { OsdAnnotation, OsdFields } from './types.js';
import { editImage, ownEntry, replaceAnnotations } from './annotation-maps.js';
import { copyAnnotation, copyHostValue, markStored } from './copy-host-value.js';

// ---------------------------------------------------------------------------
// Action type discriminated unions
// ---------------------------------------------------------------------------

/** The fields of an annotation an update may change, any subset of them. */
export type AnnotationPatch = Partial<
  Omit<OsdAnnotation, 'id' | 'imageId' | 'createdAt' | 'updatedAt'>
>;

/** One annotation's part of an `UPDATE_ANNOTATIONS`. */
export interface AnnotationUpdate {
  readonly id: AnnotationId;
  readonly patch: AnnotationPatch;
}

export type AnnotationAction =
  | {
      readonly type: 'ADD_ANNOTATION';
      readonly payload: Omit<OsdAnnotation, 'createdAt' | 'updatedAt'>;
    }
  | {
      readonly type: 'UPDATE_ANNOTATION';
      readonly payload: {
        readonly id: AnnotationId;
        readonly imageId: ImageId;
        readonly patch: AnnotationPatch;
      };
    }
  | {
      /**
       * Several annotations on one image changed by one edit, such as a moved
       * multi-selection: applied as one change, so it is one rebuild and one
       * `onAnnotationsChange`. Ids the image does not hold are skipped.
       */
      readonly type: 'UPDATE_ANNOTATIONS';
      readonly payload: {
        readonly imageId: ImageId;
        readonly updates: readonly AnnotationUpdate[];
      };
    }
  | {
      readonly type: 'DELETE_ANNOTATION';
      readonly payload: { readonly id: AnnotationId; readonly imageId: ImageId };
    }
  | {
      readonly type: 'LOAD_ANNOTATIONS';
      readonly payload: Record<ImageId, Record<AnnotationId, OsdAnnotation>>;
    };

export type UIAction =
  | { readonly type: 'SET_ACTIVE_TOOL'; readonly payload: ToolType | 'select' | null }
  | { readonly type: 'SET_ACTIVE_VIEWER_CONTROL'; readonly payload: ViewerControlId | null }
  | { readonly type: 'SET_ACTIVE_CELL'; readonly payload: number }
  | { readonly type: 'SET_SELECTED_ANNOTATION'; readonly payload: AnnotationId | null }
  | { readonly type: 'SET_BRUSH_RADIUS'; readonly payload: number }
  | { readonly type: 'SET_BRUSH_ERASING'; readonly payload: boolean }
  | {
      readonly type: 'ASSIGN_IMAGE_TO_CELL';
      readonly payload: {
        readonly cellIndex: number;
        readonly imageId: ImageId;
        /**
         * The transform the cell starts with, merged over
         * `DEFAULT_CELL_TRANSFORM` and normalized as `SET_CELL_TRANSFORM`
         * normalizes. Omitted, the cell starts at the default. Ignored when the
         * cell already shows `imageId`, since that assignment changes nothing.
         */
        readonly transform?: Partial<CellTransform> | undefined;
      };
    }
  | {
      readonly type: 'UNASSIGN_IMAGE_FROM_CELL';
      readonly payload: { readonly cellIndex: number };
    }
  | {
      readonly type: 'SET_GRID_DIMENSIONS';
      readonly payload: {
        readonly columns: number;
        readonly rows: number;
        /**
         * Transforms for cells the resize brings back into the grid, keyed by
         * cell index. A shrink keeps a pruned cell's assignment but drops its
         * transform, so a cell restored by an expand would otherwise show its
         * image at the default. An entry applies only to a cell that ends up
         * inside the grid, still has an assignment and has no transform, and
         * is merged over `DEFAULT_CELL_TRANSFORM` and normalized as
         * `SET_CELL_TRANSFORM` normalizes. The bindings pass the host's
         * `getInitialCellTransform` result for each restored cell's image.
         */
        readonly initialTransforms?:
          | Readonly<Record<number, Partial<CellTransform> | undefined>>
          | undefined;
      };
    }
  | { readonly type: 'ROTATE_CW'; readonly payload: { readonly cellIndex: number } }
  | { readonly type: 'ROTATE_CCW'; readonly payload: { readonly cellIndex: number } }
  | { readonly type: 'FLIP_H'; readonly payload: { readonly cellIndex: number } }
  | { readonly type: 'FLIP_V'; readonly payload: { readonly cellIndex: number } }
  | { readonly type: 'TOGGLE_NEGATIVE'; readonly payload: { readonly cellIndex: number } }
  | { readonly type: 'INCREASE_EXPOSURE'; readonly payload: { readonly cellIndex: number } }
  | { readonly type: 'DECREASE_EXPOSURE'; readonly payload: { readonly cellIndex: number } }
  | {
      readonly type: 'SET_EXPOSURE';
      readonly payload: { readonly cellIndex: number; readonly value: number };
    }
  | { readonly type: 'INCREASE_CONTRAST'; readonly payload: { readonly cellIndex: number } }
  | { readonly type: 'DECREASE_CONTRAST'; readonly payload: { readonly cellIndex: number } }
  | {
      readonly type: 'SET_CONTRAST';
      readonly payload: { readonly cellIndex: number; readonly value: number };
    }
  | {
      /**
       * Sets any of a cell's six transform fields absolutely, in one write.
       * Fields left out of `transform` keep their current value.
       *
       * - `rotation` is snapped to the nearest multiple of 90 (a tie such as
       *   `45` or `-135` rounds up, to `90` or `-90`) and wrapped into
       *   [0, 360), so `-90` stores `270` and `450` stores `90`.
       * - `exposure` and `contrast` are clamped to [-1, 1], as `SET_EXPOSURE`
       *   and `SET_CONTRAST` clamp them.
       * - A non-finite number, or a non-boolean flag, is ignored and the field
       *   keeps its value.
       * - `flippedH` / `flippedV` are stored exactly as given. Several
       *   combinations render alike: `{ flippedH, flippedV, rotation: 0 }`
       *   looks like `{ rotation: 180 }`, and `{ flippedV, rotation: 0 }` like
       *   `{ flippedH, rotation: 180 }` (the overlay draws a top-to-bottom flip
       *   as a left-to-right flip plus 180°). None is canonicalized, so a host
       *   reads back the form it wrote.
       *
       * An index that names no cell (negative or non-finite) is ignored; a
       * fraction truncates, as for `ASSIGN_IMAGE_TO_CELL`.
       */
      readonly type: 'SET_CELL_TRANSFORM';
      readonly payload: {
        readonly cellIndex: number;
        readonly transform: Partial<CellTransform>;
      };
    }
  | {
      readonly type: 'RESET_VIEW';
      readonly payload: {
        readonly cellIndex: number;
        /**
         * What the reset returns to, merged over `DEFAULT_CELL_TRANSFORM` and
         * normalized as `SET_CELL_TRANSFORM` normalizes. Omitted, the cell
         * returns to the default. The bindings pass the host's
         * `getInitialCellTransform` result for the cell's image here.
         */
        readonly transform?: Partial<CellTransform> | undefined;
      };
    };

export type ContextAction =
  | { readonly type: 'SET_CONTEXTS'; readonly payload: AnnotationContext[] }
  | { readonly type: 'SET_ACTIVE_CONTEXT'; readonly payload: AnnotationContextId | null }
  | { readonly type: 'SET_DISPLAYED_CONTEXTS'; readonly payload: AnnotationContextId[] };

// ---------------------------------------------------------------------------
// Cross-store validation (must be called before ADD_ANNOTATION dispatch)
// ---------------------------------------------------------------------------

/**
 * Returns true if the annotation can be added given the current context state.
 * Both framework wrappers call this before dispatching ADD_ANNOTATION.
 */
export function validateAddAnnotation(
  annotation: Omit<OsdAnnotation, 'createdAt' | 'updatedAt'>,
  contextState: ContextState,
): boolean {
  const ctx = contextState.contexts.find((c) => c.id === annotation.contextId);
  if (ctx && !isContextScopedToImage(ctx, annotation.imageId)) {
    console.warn(`Context "${ctx.label}" not scoped to image "${annotation.imageId}"`);
    return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Pure reducer functions — mutate draft in place
// Compatible with both solid-js/store produce() and immer produce()
//
// An object in a payload may be the host's own, so it is copied in, never made
// part of the state: see copyHostValue and copyAnnotation.
// ---------------------------------------------------------------------------

/** What a framework tells {@link applyAnnotationAction} about its proxies. */
export interface ApplyAnnotationOptions {
  /**
   * The state before the action, without proxies. Given it, `LOAD_ANNOTATIONS`
   * keeps the images it leaves as they were, by identity.
   */
  readonly base?: AnnotationState<OsdFields> | undefined;
  /**
   * Returns the object behind a proxy, and any other object as it is. For a
   * framework whose state the host reads through proxies, so that an annotation
   * the host passes back is recognised.
   */
  readonly toRaw?: ((value: object) => object) | undefined;
}

export function applyAnnotationAction(
  draft: AnnotationState<OsdFields>,
  action: AnnotationAction,
  { base, toRaw = (value) => value }: ApplyAnnotationOptions = {},
): void {
  switch (action.type) {
    case 'ADD_ANNOTATION': {
      const annotation = copyAnnotation(action.payload, toRaw);
      const now = new Date().toISOString();
      editImage(draft, annotation.imageId, [annotation.id], (imageAnns) => {
        imageAnns[annotation.id] = markStored({ ...annotation, createdAt: now, updatedAt: now });
      });
      draft.changeCounter += 1;
      break;
    }
    case 'UPDATE_ANNOTATION': {
      const { id, imageId, patch } = action.payload;
      if (updateImage(draft, imageId, [{ id, patch }], toRaw)) draft.changeCounter += 1;
      break;
    }
    case 'UPDATE_ANNOTATIONS': {
      const { imageId, updates } = action.payload;
      if (updateImage(draft, imageId, updates, toRaw)) draft.changeCounter += 1;
      break;
    }
    case 'DELETE_ANNOTATION': {
      const { id, imageId } = action.payload;
      if (ownEntry(draft.byImage, imageId)) {
        editImage(draft, imageId, [id], (imageAnns) => {
          delete imageAnns[id];
        });
        draft.changeCounter += 1;
      }
      break;
    }
    case 'LOAD_ANNOTATIONS': {
      replaceAnnotations(draft, action.payload, base, toRaw);
      draft.changeCounter += 1;
      break;
    }
  }
}

/** Applies the updates whose annotation the image holds. Returns whether there was one. */
function updateImage(
  draft: AnnotationState<OsdFields>,
  imageId: ImageId,
  updates: readonly AnnotationUpdate[],
  toRaw: (value: object) => object,
): boolean {
  const held = ownEntry(draft.byImage, imageId);
  // Copied before anything is written, since a copy can throw.
  const known = held
    ? updates
        .filter(({ id }) => Object.hasOwn(held, id))
        .map(({ id, patch }) => ({ id, patch: copyAnnotation(patch, toRaw) }))
    : [];
  if (known.length === 0) return false;
  const now = new Date().toISOString();
  editImage(
    draft,
    imageId,
    known.map(({ id }) => id),
    (imageAnns) => {
      for (const { id, patch } of known) {
        imageAnns[id] = markStored({
          ...imageAnns[id]!,
          ...patch,
          updatedAt: now,
        });
      }
    },
  );
  return true;
}

/**
 * The cell an assignment is keyed on, or `undefined` if the input names none.
 *
 * Fractions truncate — the records are keyed by whole numbers, so `1.5` would
 * otherwise write a key nothing reads. Negative and non-finite input returns
 * `undefined` so the caller can ignore it: substituting cell 0 would let a
 * caller bug overwrite or empty the one cell that is always on screen.
 *
 * Deliberately not screened against the grid: `SET_GRID_DIMENSIONS` keeps the
 * assignments of pruned cells for a later expand, so an out-of-grid index is
 * meaningful here.
 */
function toCellIndex(value: number): number | undefined {
  return Number.isFinite(value) && value >= 0 ? Math.trunc(value) : undefined;
}

/**
 * A grid dimension the viewer can actually render: a whole number of at least
 * one. Non-finite input collapses to a 1x1 grid rather than propagating.
 */
function toGridDimension(value: number): number {
  const whole = Math.trunc(value);
  return Number.isFinite(whole) ? Math.max(1, whole) : 1;
}

/** Clamps a tone value to [-1, 1] and strips floating-point noise. */
function toToneValue(value: number): number {
  // `+ 0` turns a `-0` (from e.g. `-0.0001`) into `0`.
  return Math.round(Math.max(Math.min(value, 1), -1) * 1000) / 1000 + 0;
}

/**
 * Snaps a rotation to the nearest quarter turn, wrapped into [0, 360). A tie
 * rounds up (towards +Infinity), as `Math.round` does: `45` gives `90`, `-45`
 * gives `0`.
 */
function toQuarterTurn(degrees: number): number {
  const snapped = (Math.round(degrees / 90) * 90) % 360;
  // `+ 0` turns a `-0` into `0`.
  return (snapped < 0 ? snapped + 360 : snapped) + 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * `base` with every valid field of `patch` applied, normalized as
 * `SET_CELL_TRANSFORM` documents. Always a new object.
 */
function mergeCellTransform(base: CellTransform, patch: Partial<CellTransform>): CellTransform {
  // Read as unknown: the payload is public and may come from untyped callers.
  const { rotation, flippedH, flippedV, exposure, contrast, inverted } = patch as {
    readonly [K in keyof CellTransform]?: unknown;
  };
  return {
    rotation: isFiniteNumber(rotation) ? toQuarterTurn(rotation) : base.rotation,
    flippedH: typeof flippedH === 'boolean' ? flippedH : base.flippedH,
    flippedV: typeof flippedV === 'boolean' ? flippedV : base.flippedV,
    exposure: isFiniteNumber(exposure) ? toToneValue(exposure) : base.exposure,
    contrast: isFiniteNumber(contrast) ? toToneValue(contrast) : base.contrast,
    inverted: typeof inverted === 'boolean' ? inverted : base.inverted,
  };
}

/**
 * The transform a cell starts at, or returns to on reset, given what the host's
 * `getInitialCellTransform` returned for its image: `transform` merged over
 * `DEFAULT_CELL_TRANSFORM` and normalized as `SET_CELL_TRANSFORM` normalizes
 * (rotation snapped to a quarter turn, tone values clamped, invalid fields
 * ignored). `undefined` gives the default. Always a new object.
 *
 * The reducer applies exactly this for `ASSIGN_IMAGE_TO_CELL` and
 * `RESET_VIEW`, so a view control comparing the current transform against it
 * (with {@link isSameCellTransform}) knows whether a reset would change
 * anything.
 */
export function resolveInitialCellTransform(
  transform: Partial<CellTransform> | undefined,
): CellTransform {
  return transform
    ? mergeCellTransform(DEFAULT_CELL_TRANSFORM, transform)
    : { ...DEFAULT_CELL_TRANSFORM };
}

/** Whether two cell transforms are equal field by field. */
export function isSameCellTransform(a: CellTransform, b: CellTransform): boolean {
  return (
    a.rotation === b.rotation &&
    a.flippedH === b.flippedH &&
    a.flippedV === b.flippedV &&
    a.exposure === b.exposure &&
    a.contrast === b.contrast &&
    a.inverted === b.inverted
  );
}

export function applyUIAction(draft: UIState, action: UIAction): void {
  switch (action.type) {
    case 'SET_ACTIVE_TOOL':
      draft.activeTool = action.payload;
      // One interaction owns the pointer at a time: selecting a tool exits any
      // active viewer control.
      if (action.payload !== null) {
        draft.activeViewerControl = null;
      }
      break;
    case 'SET_ACTIVE_VIEWER_CONTROL':
      draft.activeViewerControl = action.payload;
      // Activating a viewer control exits any active annotation tool.
      if (action.payload !== null) {
        draft.activeTool = null;
      }
      break;
    case 'SET_ACTIVE_CELL': {
      // The active cell always addresses a cell the grid renders. Everything
      // keyed on it — the image it shows, its view transform, the tools it
      // enables — is then reading state the user can actually see, with no
      // scoping needed at the point of use.
      //
      // The consequence for hosts is an ordering rule: size the grid before
      // restoring a saved active cell, or the index is clamped to what
      // currently exists. `SET_GRID_DIMENSIONS` clamps as well, so the pair
      // keeps the invariant however the two are sequenced.
      //
      // Clamped rather than ignored, so the result is always a real cell:
      // `SET_GRID_DIMENSIONS` keeps the grid at one cell or more, so `maxIndex`
      // is never negative. Unlike an assignment, this needs *some* cell for any
      // input, so it clamps instead of using `toCellIndex`: fractions truncate,
      // ±Infinity lands on an end, and `NaN` — which survives every comparison
      // — falls back to the first cell.
      const maxIndex = draft.gridColumns * draft.gridRows - 1;
      const requested = Math.trunc(action.payload);
      draft.activeCellIndex = Number.isNaN(requested)
        ? 0
        : Math.max(0, Math.min(requested, maxIndex));
      break;
    }
    case 'SET_BRUSH_RADIUS':
      // Clamped here so every caller — toolbar, keyboard, host code — gets the
      // same guarantee without repeating the bounds.
      //
      // NaN has to be screened before the clamp, not by it: it survives both
      // Math.round and the min/max pair. A host binding a text field
      // (`setBrushRadius(Number(value))`) would otherwise put NaN into state,
      // and every subsequent stroke would silently no-op on the rasterizer's
      // finiteness guards — with the resize keys unable to recover it, since
      // they step from the current value.
      if (Number.isFinite(action.payload)) {
        draft.brushRadius = Math.min(
          MAX_BRUSH_RADIUS,
          Math.max(MIN_BRUSH_RADIUS, Math.round(action.payload)),
        );
      }
      break;
    case 'SET_BRUSH_ERASING':
      draft.brushErasing = action.payload;
      break;
    case 'SET_SELECTED_ANNOTATION':
      draft.selectedAnnotationId = action.payload;
      break;
    case 'ASSIGN_IMAGE_TO_CELL': {
      const cellIndex = toCellIndex(action.payload.cellIndex);
      if (cellIndex === undefined) break;
      // Assigning the image a cell already shows changes nothing. Without this,
      // pressing the active cell's own filmstrip thumbnail silently reset the
      // cell's rotation, flip, negative, exposure and contrast (#212).
      if (draft.gridAssignments[cellIndex] === action.payload.imageId) break;
      draft.gridAssignments[cellIndex] = action.payload.imageId;
      // In the same write as the assignment, so a host's stored orientation
      // never shows a frame at the default (#256).
      draft.cellTransforms[cellIndex] = resolveInitialCellTransform(action.payload.transform);
      break;
    }
    case 'UNASSIGN_IMAGE_FROM_CELL': {
      // Back to the empty state every cell starts in, which `GridView` already
      // renders as the "Assign an image" placeholder. Dropping the transform
      // mirrors ASSIGN_IMAGE_TO_CELL, which resets it whenever a cell's image
      // changes.
      //
      // `selectedAnnotationId` is deliberately left alone: it is global, so
      // another cell may still show the image whose annotation is selected.
      // The bindings' actions, which see the annotations too, drop it once no
      // cell does (`isSelectionShown`).
      const cellIndex = toCellIndex(action.payload.cellIndex);
      if (cellIndex === undefined) break;
      delete draft.gridAssignments[cellIndex];
      delete draft.cellTransforms[cellIndex];
      break;
    }
    case 'SET_GRID_DIMENSIONS': {
      // At least one cell, always. `setGridDimensions` is public and takes raw
      // numbers, and a zero-cell grid would make `maxIndex` -1 — leaving the
      // active-cell clamp below nothing valid to land on, and every reader
      // keyed on the active cell addressing a cell that does not exist.
      // `GridControls` and the grid shortcuts already floor at 1; this makes
      // the reducer agree with its own callers rather than trust them.
      //
      // `toGridDimension` also absorbs the values a bare `Math.max(1, …)` lets
      // through: `Math.max(1, NaN)` is `NaN`, which would poison `maxIndex` and
      // every clamp derived from it, and ±Infinity names no renderable grid.
      const columns = toGridDimension(action.payload.columns);
      const rows = toGridDimension(action.payload.rows);
      draft.gridColumns = columns;
      draft.gridRows = rows;
      const maxIndex = columns * rows - 1;
      for (const indexStr of Object.keys(draft.cellTransforms)) {
        const index = parseInt(indexStr, 10);
        if (index > maxIndex) {
          delete draft.cellTransforms[index];
        }
      }
      // Assignments for pruned cells are deliberately NOT removed: a
      // shrink/expand round trip is expected to restore what those cells were
      // showing. Consumers that must ignore them scope by the cell count
      // instead (see `getCellAssignmentState`).
      //
      // Their transforms are pruned (#65), so a restored cell would show its
      // image at the default. With a host's `getInitialCellTransform`, the
      // bindings pass each restored cell's initial transform here, and it
      // lands in this same write: the cell returns at its stored orientation,
      // as a fresh assignment would start (#256).
      const initialTransforms = action.payload.initialTransforms;
      if (initialTransforms) {
        for (const [indexStr, transform] of Object.entries(initialTransforms)) {
          const index = toCellIndex(Number(indexStr));
          if (
            index === undefined ||
            index > maxIndex ||
            transform === undefined ||
            draft.gridAssignments[index] === undefined ||
            draft.cellTransforms[index] !== undefined
          ) {
            continue;
          }
          draft.cellTransforms[index] = resolveInitialCellTransform(transform);
        }
      }
      //
      // Resizing must hold the same invariant `SET_ACTIVE_CELL` does, so a
      // shrink cannot strand the active cell outside the grid. The floor above
      // keeps `maxIndex` at 0 or more, so this only ever moves the index down.
      draft.activeCellIndex = Math.min(draft.activeCellIndex, maxIndex);
      break;
    }
    case 'ROTATE_CW': {
      const current = draft.cellTransforms[action.payload.cellIndex] ?? {
        ...DEFAULT_CELL_TRANSFORM,
      };
      draft.cellTransforms[action.payload.cellIndex] = {
        ...current,
        rotation: (current.rotation + 90) % 360,
      };
      break;
    }
    case 'ROTATE_CCW': {
      const current = draft.cellTransforms[action.payload.cellIndex] ?? {
        ...DEFAULT_CELL_TRANSFORM,
      };
      draft.cellTransforms[action.payload.cellIndex] = {
        ...current,
        rotation: (current.rotation + 270) % 360,
      };
      break;
    }
    case 'FLIP_H': {
      const current = draft.cellTransforms[action.payload.cellIndex] ?? {
        ...DEFAULT_CELL_TRANSFORM,
      };
      draft.cellTransforms[action.payload.cellIndex] = { ...current, flippedH: !current.flippedH };
      break;
    }
    case 'FLIP_V': {
      const current = draft.cellTransforms[action.payload.cellIndex] ?? {
        ...DEFAULT_CELL_TRANSFORM,
      };
      draft.cellTransforms[action.payload.cellIndex] = { ...current, flippedV: !current.flippedV };
      break;
    }
    case 'TOGGLE_NEGATIVE': {
      const current = draft.cellTransforms[action.payload.cellIndex] ?? {
        ...DEFAULT_CELL_TRANSFORM,
      };
      draft.cellTransforms[action.payload.cellIndex] = { ...current, inverted: !current.inverted };
      break;
    }
    case 'INCREASE_EXPOSURE': {
      const current = draft.cellTransforms[action.payload.cellIndex] ?? {
        ...DEFAULT_CELL_TRANSFORM,
      };
      const exposure = Math.min(current.exposure + 0.1, 1);
      draft.cellTransforms[action.payload.cellIndex] = {
        ...current,
        exposure: Math.round(exposure * 10) / 10,
      };
      break;
    }
    case 'DECREASE_EXPOSURE': {
      const current = draft.cellTransforms[action.payload.cellIndex] ?? {
        ...DEFAULT_CELL_TRANSFORM,
      };
      const exposure = Math.max(current.exposure - 0.1, -1);
      draft.cellTransforms[action.payload.cellIndex] = {
        ...current,
        exposure: Math.round(exposure * 10) / 10,
      };
      break;
    }
    case 'SET_EXPOSURE': {
      const current = draft.cellTransforms[action.payload.cellIndex] ?? {
        ...DEFAULT_CELL_TRANSFORM,
      };
      const exposure = Math.max(Math.min(action.payload.value, 1), -1);
      // Store faithfully — the caller (e.g. the drag control's `step`) owns the
      // resolution of change. Round only to strip floating-point noise so the
      // value stays clean for display and the `brightness()` filter.
      draft.cellTransforms[action.payload.cellIndex] = {
        ...current,
        exposure: Math.round(exposure * 1000) / 1000,
      };
      break;
    }
    case 'INCREASE_CONTRAST': {
      const current = draft.cellTransforms[action.payload.cellIndex] ?? {
        ...DEFAULT_CELL_TRANSFORM,
      };
      const contrast = Math.min(current.contrast + 0.1, 1);
      draft.cellTransforms[action.payload.cellIndex] = {
        ...current,
        contrast: Math.round(contrast * 10) / 10,
      };
      break;
    }
    case 'DECREASE_CONTRAST': {
      const current = draft.cellTransforms[action.payload.cellIndex] ?? {
        ...DEFAULT_CELL_TRANSFORM,
      };
      const contrast = Math.max(current.contrast - 0.1, -1);
      draft.cellTransforms[action.payload.cellIndex] = {
        ...current,
        contrast: Math.round(contrast * 10) / 10,
      };
      break;
    }
    case 'SET_CONTRAST': {
      const current = draft.cellTransforms[action.payload.cellIndex] ?? {
        ...DEFAULT_CELL_TRANSFORM,
      };
      const contrast = Math.max(Math.min(action.payload.value, 1), -1);
      // Same contract as SET_EXPOSURE: the caller (e.g. the drag control's
      // `step`) owns the resolution of change; rounding here only strips
      // floating-point noise.
      draft.cellTransforms[action.payload.cellIndex] = {
        ...current,
        contrast: Math.round(contrast * 1000) / 1000,
      };
      break;
    }
    case 'SET_CELL_TRANSFORM': {
      const cellIndex = toCellIndex(action.payload.cellIndex);
      if (cellIndex === undefined) break;
      const current = draft.cellTransforms[cellIndex] ?? DEFAULT_CELL_TRANSFORM;
      draft.cellTransforms[cellIndex] = mergeCellTransform(current, action.payload.transform);
      break;
    }
    case 'RESET_VIEW': {
      const cellIndex = toCellIndex(action.payload.cellIndex);
      if (cellIndex === undefined) break;
      draft.cellTransforms[cellIndex] = resolveInitialCellTransform(action.payload.transform);
      break;
    }
  }
}

export function applyContextAction(draft: ContextState, action: ContextAction): void {
  switch (action.type) {
    case 'SET_CONTEXTS':
      draft.contexts = copyHostValue(action.payload);
      break;
    case 'SET_ACTIVE_CONTEXT':
      draft.activeContextId = action.payload;
      break;
    case 'SET_DISPLAYED_CONTEXTS':
      draft.displayedContextIds = [...action.payload];
      break;
  }
}
