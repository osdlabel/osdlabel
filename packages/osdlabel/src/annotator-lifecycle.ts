import type { AnnotationTool } from '@osdlabel/fabric-annotations';
import type { AnnotationState, UIState } from '@osdlabel/viewer-api';
import { getGridCellCount } from './cell-assignment.js';
import type { OsdFields } from './types.js';

/**
 * What an annotator provider tells the tools running under it about itself,
 * shared by the Solid and React providers and their `useAnnotationTool`.
 *
 * Plumbing between this package and the two bindings, which import it as
 * `osdlabel/annotator-lifecycle`. Not in the package's barrel on purpose.
 */
export interface AnnotatorLifecycle {
  /**
   * The provider itself is going away, not just a cell or a tool. Set before
   * any tool under it is retired; see {@link retireTool}.
   */
  unmounting: boolean;
  /**
   * Calls `listener` before all annotations are replaced (`loadAnnotations`),
   * and what it returns, right after. Returns the unsubscribe.
   */
  onAnnotationsReplace(listener: () => (() => void) | undefined): () => void;
  /**
   * Runs `write`, which replaces all annotations, between the two calls. A
   * listener that throws is reported, and stops neither the write nor the rest.
   */
  replaceAnnotations(write: () => void): void;
}

export function createAnnotatorLifecycle(): AnnotatorLifecycle {
  const listeners = new Set<() => (() => void) | undefined>();
  return {
    unmounting: false,
    onAnnotationsReplace(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    replaceAnnotations(write) {
      const after: (() => void)[] = [];
      for (const listener of [...listeners]) {
        attempt(() => {
          const then = listener();
          if (then) after.push(then);
        }, reportUncaught);
      }
      try {
        write();
      } finally {
        for (const then of after) attempt(then, reportUncaught);
      }
    },
  };
}

/**
 * Deactivates a tool from a framework's effect cleanup. Never throws: an error
 * escaping a cleanup stops Solid's teardown half way, and takes React's
 * nearest error boundary, usually the whole annotator, with it.
 *
 * While the provider stays (a change of tool, context, cell, image or grid),
 * deactivating the brush commits its open stroke (#239), and an error a host
 * callback throws from that commit is reported as uncaught (`reportError`):
 * what becomes of one thrown when the stroke ends with the pointer's release,
 * inside a DOM event.
 *
 * When the provider itself is going away the stroke is discarded first. Its
 * store dies with it, so a commit could only reach the host through a callback
 * made during the unmount, when what the callback closes over may already
 * belong to the next document.
 */
export function retireTool(tool: AnnotationTool, lifecycle: AnnotatorLifecycle): void {
  if (!lifecycle.unmounting) {
    attempt(() => tool.deactivate(), reportUncaught);
    return;
  }
  // Apart, so that a failure to discard still deactivates.
  attempt(() => tool.cancel(), logWhileUnmounting);
  attempt(() => tool.deactivate(), logWhileUnmounting);
}

/**
 * Whether a cell of the current grid shows the image the selected annotation
 * is on. The bindings compare it before and after a change of the grid, and
 * drop a selection that is shown no longer: nothing on screen marks it, yet
 * Delete would remove it once its image is back. Compared, not just checked
 * afterwards, so that a host may select first and show the image next.
 */
export function isSelectionShown(
  ui: Partial<
    Pick<UIState, 'selectedAnnotationId' | 'gridAssignments' | 'gridColumns' | 'gridRows'>
  >,
  annotationState: AnnotationState<OsdFields>,
): boolean {
  const { selectedAnnotationId: id, gridAssignments, gridColumns, gridRows } = ui;
  if (id == null || !gridAssignments || gridColumns === undefined || gridRows === undefined) {
    return false;
  }
  const cellCount = getGridCellCount({ gridColumns, gridRows });
  for (let cell = 0; cell < cellCount; cell += 1) {
    const imageId = gridAssignments[cell];
    if (imageId !== undefined && annotationState.byImage[imageId]?.[id]) return true;
  }
  return false;
}

function attempt(run: () => void, onError: (error: unknown) => void): void {
  try {
    run();
  } catch (error) {
    onError(error);
  }
}

function logWhileUnmounting(error: unknown): void {
  console.error('osdlabel: a tool failed to deactivate while the annotator unmounted', error);
}

function reportUncaught(error: unknown): void {
  if (typeof reportError === 'function') {
    reportError(error);
    return;
  }
  setTimeout(() => {
    throw error;
  });
}
