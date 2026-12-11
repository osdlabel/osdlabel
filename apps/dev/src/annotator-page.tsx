import { render } from 'solid-js/web';
import { Annotator, createImageId, createAnnotationContextId } from '@osdlabel/solid';
import type { AnnotationContext, CellTransform, ImageId, ImageSource } from '@osdlabel/solid';

/**
 * The stock `<Annotator>`, mounted as a host would mount it.
 *
 * `App.tsx` composes its own layout from the individual components, so it never
 * renders `<Annotator>` itself — and bugs that live only in the stock layout
 * went unexercised (#147: its toolbar bar did not wrap, and below ~700px the
 * right-hand controls were clipped and unreachable).
 *
 * The container width comes from `?width=<px>` (default 560) so a spec can
 * pin a narrow host. `?statusBar=hidden` passes `showStatusBar={false}`; the
 * bar shows otherwise. `?contextLabel=<word>` passes `contextLabel` (#250).
 * `?initialTransform=on` passes `getInitialCellTransform`, giving the portrait
 * image a stored orientation of 90° flipped left-to-right (#256); without it
 * every image starts at the default.
 * Local images only; see `offline.spec.ts`.
 */

const IMAGES: ImageSource[] = [
  { id: createImageId('landscape'), tileSource: './sample-data/landscape.png', label: 'Landscape' },
  { id: createImageId('portrait'), tileSource: './sample-data/portrait.png', label: 'Portrait' },
];

const CONTEXTS: AnnotationContext[] = [
  {
    id: createAnnotationContextId('general'),
    label: 'General',
    tools: [{ type: 'rectangle' }, { type: 'circle' }, { type: 'line' }, { type: 'point' }],
  },
  // A second context, so context cycling has somewhere to go. Same tools and a
  // shorter label, so the toolbar bar's layout is unchanged.
  {
    id: createAnnotationContextId('review'),
    label: 'Review',
    tools: [{ type: 'rectangle' }, { type: 'circle' }, { type: 'line' }, { type: 'point' }],
  },
];

const params = new URLSearchParams(window.location.search);
const requested = Number(params.get('width'));
const width = Number.isFinite(requested) && requested > 0 ? requested : 560;
const showStatusBar = params.get('statusBar') !== 'hidden';
const contextLabel = params.get('contextLabel') ?? undefined;

/** The orientation a host stores per image, for `?initialTransform=on` (#256). */
const STORED_TRANSFORMS: Partial<Record<ImageId, Partial<CellTransform>>> = {
  [createImageId('portrait')]: { rotation: 90, flippedH: true },
};
const getInitialCellTransform =
  params.get('initialTransform') === 'on'
    ? (imageId: ImageId): Partial<CellTransform> | undefined => STORED_TRANSFORMS[imageId]
    : undefined;

const root = document.getElementById('app');
if (root) {
  render(
    () => (
      <div data-testid="annotator-host" style={{ width: `${width}px`, height: '100%' }}>
        <Annotator
          images={IMAGES}
          contexts={CONTEXTS}
          showGridControls
          showContextSwitcher
          showStatusBar={showStatusBar}
          contextLabel={contextLabel}
          getInitialCellTransform={getInitialCellTransform}
          testMode
        />
      </div>
    ),
    root,
  );
}
