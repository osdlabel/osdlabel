import type { AnnotationTool } from '@osdlabel/fabric-annotations';

/**
 * What an annotator provider tells the tools running under it about itself,
 * shared by the Solid and React providers and their `useAnnotationTool`.
 */
export interface AnnotatorLifecycle {
  /**
   * The provider itself is going away, not just a cell or a tool. Set before
   * any tool under it is retired; see {@link retireTool}.
   */
  unmounting: boolean;
  /** Calls `listener` before all annotations are replaced (`loadAnnotations`). Returns the unsubscribe. */
  onAnnotationsReplaced(listener: () => void): () => void;
  /** Tells the listeners. Called by the provider's `loadAnnotations`. */
  notifyAnnotationsReplaced(): void;
}

export function createAnnotatorLifecycle(): AnnotatorLifecycle {
  const listeners = new Set<() => void>();
  return {
    unmounting: false,
    onAnnotationsReplaced(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    notifyAnnotationsReplaced() {
      for (const listener of [...listeners]) listener();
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
  try {
    if (lifecycle.unmounting) tool.cancel();
    tool.deactivate();
  } catch (error) {
    if (lifecycle.unmounting) {
      console.error('osdlabel: a tool failed to deactivate while the annotator unmounted', error);
    } else {
      reportUncaught(error);
    }
  }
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
