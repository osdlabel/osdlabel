import type { AnnotationId, BuiltInToolType, ToolRegistry, ToolType } from '@osdlabel/annotation';
import type { ImageId, AnnotationState } from '@osdlabel/viewer-api';
import type {
  AnnotationContextId,
  ContextState,
  ConstraintStatus,
} from '@osdlabel/annotation-context';
import { isContextScopedToImage, getCountableImageIds } from '@osdlabel/annotation-context';
import { BUILT_IN_TOOLS } from './built-in-tools.js';
import type { OsdAnnotation, OsdFields } from './types.js';

const BUILT_IN_TOOL_TYPES: readonly BuiltInToolType[] = [
  'rectangle',
  'circle',
  'line',
  'point',
  'polyline',
  'freeHandPath',
  'segmentationBrush',
] as const;

/**
 * Pure function that computes constraint status from current state.
 * Framework wrappers memoize this (createMemo in Solid, useMemo in React).
 *
 * `enabled` means the tool can do something now. For every vector tool that
 * is "may add an annotation": the count is under the limit. The brush also
 * edits in place, so it stays enabled at its limit while a mask it can refine
 * is selected — one of the active context's masks on the current image —
 * which is why the selection is an input here. Whether a tool may *add* is
 * {@link canAddAnnotation}; reading `enabled` for that lets the brush start a
 * new mask past its limit.
 */
export function computeConstraintStatus(
  contextState: ContextState,
  annotationState: AnnotationState<OsdFields>,
  currentImageId: ImageId | undefined,
  selectedAnnotationId: AnnotationId | null = null,
  tools: ToolRegistry = BUILT_IN_TOOLS,
): ConstraintStatus {
  const activeContext = contextState.contexts.find((c) => c.id === contextState.activeContextId);

  const result: Partial<ConstraintStatus> = {};
  const toolTypes = new Set<ToolType>([
    ...BUILT_IN_TOOL_TYPES,
    ...tools.tools.map((tool) => tool.id),
  ]);

  if (!activeContext || !currentImageId || !isContextScopedToImage(activeContext, currentImageId)) {
    for (const type of toolTypes) {
      result[type] = { enabled: false, currentCount: 0, maxCount: null };
    }
    return result as ConstraintStatus;
  }

  /** Whether `type` can edit the selected annotation in place. Asked only of a tool at its limit. */
  const isUsableAtLimit = (type: ToolType): boolean => {
    const usableAtLimit = tools.tool(type)?.usableAtLimit;
    const selected =
      usableAtLimit &&
      selectedInContext(annotationState, currentImageId, activeContext.id, selectedAnnotationId);
    return selected !== undefined && (usableAtLimit?.(selected) ?? false);
  };

  for (const type of toolTypes) {
    const toolConstraint = activeContext.tools.find((t) => t.type === type);
    if (!toolConstraint) {
      result[type] = { enabled: false, currentCount: 0, maxCount: null };
    } else {
      const countScope = toolConstraint.countScope ?? 'global';
      const currentCount = countAnnotationsForContextAndType(
        annotationState,
        activeContext.id,
        type,
        getCountableImageIds(activeContext, currentImageId, countScope),
      );
      const maxCount = toolConstraint.maxCount ?? null;
      const underLimit = maxCount === null || currentCount < maxCount;
      const enabled = underLimit || isUsableAtLimit(type);

      result[type] = {
        enabled,
        currentCount,
        maxCount,
      };
    }
  }
  return result as ConstraintStatus;
}

export function countAnnotationsForContextAndType(
  annotationState: AnnotationState<OsdFields>,
  contextId: AnnotationContextId,
  type: ToolType,
  scopedImageIds?: readonly ImageId[] | undefined,
): number {
  let count = 0;
  const imageBuckets = scopedImageIds
    ? scopedImageIds.map((id) => annotationState.byImage[id])
    : Object.values(annotationState.byImage);

  for (const imageAnns of imageBuckets) {
    if (!imageAnns) continue;
    for (const ann of Object.values(imageAnns)) {
      if (ann.contextId === contextId && ann.toolType === type) {
        count++;
      }
    }
  }

  return count;
}

/**
 * Whether the selection is a mask the brush may refine: on this image, in the
 * active context. When it is not, the next paint stroke creates a mask — what
 * a "New mask" control shows as pressed.
 */
export function canRefineSelectedMask(
  annotationState: AnnotationState<OsdFields>,
  currentImageId: ImageId,
  activeContextId: AnnotationContextId,
  selectedAnnotationId: AnnotationId | null,
): boolean {
  const selected = selectedInContext(
    annotationState,
    currentImageId,
    activeContextId,
    selectedAnnotationId,
  );
  return selected?.geometry.type === 'mask';
}

/** The selected annotation, if it is on this image and in the active context. */
function selectedInContext(
  annotationState: AnnotationState<OsdFields>,
  currentImageId: ImageId,
  activeContextId: AnnotationContextId,
  selectedAnnotationId: AnnotationId | null,
): OsdAnnotation | undefined {
  if (selectedAnnotationId === null) return undefined;
  const selected = annotationState.byImage[currentImageId]?.[selectedAnnotationId];
  return selected?.contextId === activeContextId ? selected : undefined;
}

/**
 * Whether `type` may add an annotation now: enabled, and under its limit.
 *
 * Distinct from `enabled` for the brush, which stays usable at its limit to
 * refine the selected mask but may not start another; see
 * {@link computeConstraintStatus}.
 */
export function canAddAnnotation(status: ConstraintStatus, type: ToolType): boolean {
  const s = status[type];
  return s !== undefined && s.enabled && (s.maxCount === null || s.currentCount < s.maxCount);
}
