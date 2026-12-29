import { createContext } from 'solid-js';
import { createAnnotatorLifecycle, type AnnotatorLifecycle } from 'osdlabel/annotator-lifecycle';

/**
 * The provider's {@link AnnotatorLifecycle}, for `useAnnotationTool`. Internal,
 * and so apart from `useAnnotator()`'s value, which is public. The default
 * stands in for a provider a test replaces: it never unmounts.
 *
 * @internal
 */
export const LifecycleContext = createContext<
  AnnotatorLifecycle & {
    /** The state is in a store the host created, and may be older than this mount. */
    readonly ownedByHost?: boolean;
  }
>(createAnnotatorLifecycle());
