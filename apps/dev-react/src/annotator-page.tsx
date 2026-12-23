import { useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Annotator,
  createAnnotatorStore,
  createImageId,
  createAnnotationContextId,
} from '@osdlabel/react';
import type { AnnotationContext, CellTransform, ImageId, ImageSource } from '@osdlabel/react';

/**
 * The stock `<Annotator>`, mounted as a host would mount it — the React twin of
 * `apps/dev/src/annotator-page.tsx`, which explains why the page exists (#147).
 * `annotator-layout.spec.ts` and `grid-popover.spec.ts` run against both.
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

/** `?hostStore=on` (#229): the host owns the store, and a button unmounts the annotator. */
const hostStore = params.get('hostStore') === 'on' ? createAnnotatorStore() : undefined;
if (hostStore) Object.assign(window, { __hostStore: hostStore });
const HostOwned = ({ store }: { store: NonNullable<typeof hostStore> }) => {
  const [mounted, setMounted] = useState(true);
  const status = useSyncExternalStore(store.subscribe, store.getConstraintStatus);
  return (
    <div style={{ width: `${width}px`, height: '90%' }}>
      <button data-testid="host-toggle" onClick={() => setMounted((m) => !m)}>
        toggle
      </button>
      <output data-testid="host-count">{status.rectangle.currentCount}</output>
      {mounted && <Annotator images={IMAGES} contexts={CONTEXTS} store={store} testMode />}
    </div>
  );
};

const root = document.getElementById('app');
if (root && hostStore) {
  createRoot(root).render(<HostOwned store={hostStore} />);
} else if (root) {
  createRoot(root).render(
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
    </div>,
  );
}
