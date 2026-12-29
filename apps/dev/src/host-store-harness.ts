import {
  createAnnotationContextId,
  createAnnotationFromGeometry,
  createAnnotationId,
  createImageId,
  type AnnotationContext,
  type AnnotationState,
  type ContextState,
  type ImageSource,
  type OsdFields,
  type UIState,
} from 'osdlabel';

/**
 * The framework-neutral half of `host-store.html`, shared by the SolidJS page
 * here and the React page in `apps/dev-react` (#229). Imports only from
 * `osdlabel`.
 */

const imageId = createImageId('landscape');
const contextId = createAnnotationContextId('general');

export const HOST_IMAGES: readonly ImageSource[] = [
  { id: imageId, tileSource: './sample-data/landscape.png', label: 'Landscape' },
  { id: createImageId('portrait'), tileSource: './sample-data/portrait.png', label: 'Portrait' },
];

/** New objects on every call, as a host building its contexts in render makes. */
export const hostContexts = (): AnnotationContext[] => [
  { id: createAnnotationContextId('review'), label: 'Review', tools: [{ type: 'circle' }] },
  { id: contextId, label: 'General', tools: [{ type: 'rectangle' }, { type: 'circle' }] },
];

/** The rectangle the page's own Add button puts at the top left of the landscape image. */
export const hostRectangle = () =>
  createAnnotationFromGeometry(
    { type: 'rectangle', origin: { x: 20, y: 20 }, width: 60, height: 60, rotation: 0 },
    { id: createAnnotationId('from-host'), imageId, contextId, toolType: 'rectangle' },
  );

/**
 * What the page prints of its store, as JSON in the hidden `host-state`
 * element. Whatever a remount must keep is in here.
 */
export interface HostStateReadout {
  readonly annotations: readonly string[];
  readonly ui: UIState;
  readonly activeContextId: string | null;
}
export const readHostState = (
  annotationState: AnnotationState<OsdFields>,
  ui: UIState,
  contextState: ContextState,
): string =>
  JSON.stringify({
    annotations: Object.values(annotationState.byImage).flatMap((byId) => Object.keys(byId)),
    ui,
    activeContextId: contextState.activeContextId,
  } satisfies HostStateReadout);
