import { createSignal, createEffect, Show } from 'solid-js';
import { BRUSH_MAX_PIXELS, coarsenNotice } from './brush-query.js';
import { QUERY_IMAGES } from './large-image.js';
import { installPointerRecorder } from './pointer-recorder.js';
import { render } from 'solid-js/web';
import {
  Toolbar,
  StatusBar,
  GridView,
  Filmstrip,
  GridControls,
  ViewControls,
  createImageId,
  AnnotatorProvider,
  useAnnotator,
  serialize,
  deserialize,
  cocoRleCodec,
  cocoRleUncompressedCodec,
  createMaskCodecRegistry,
  createMeasurementProvider,
  createLabelProvider,
  createDistanceProvider,
  withSelectionEmphasis,
  geometryMathFor,
  measureLength,
} from '@osdlabel/solid';
import type {
  AnnotationContextId,
  AnnotationContext,
  ImageSource,
  DecorationProvider,
  DomDecoration,
  TextDecoration,
  OsdFields,
} from '@osdlabel/solid';
import { FabricObject } from 'fabric';
import { ellipseDescriptor, ellipseTool } from '@osdlabel/ellipse';

// NOTE: initFabricModule() is intentionally NOT called here. The library
// registers the Fabric `id` custom property automatically when a FabricOverlay
// mounts, so this dev harness dogfoods that auto-registration. The E2E test
// `auto-init-fabric.spec.ts` relies on this.

/**
 * Local images only. These were remote DZI tile sources until issue #144: the
 * E2E suite could not run without network access, and 23 of its specs failed
 * wherever `openseadragon.github.io` was unreachable.
 *
 * The three `.png` sources go through OSD's `type: 'image'` tile source (see
 * `openImage`) and have distinct aspect ratios, so switching between them
 * exercises different fit and zoom behaviour. `tiled.dzi` is a vendored Deep
 * Zoom pyramid, so the DZI branch is exercised too — offline. Every asset is
 * synthetic and carries no third-party licence; see `sample-data/README.md`.
 *
 * Do not add a remote source here: `offline.spec.ts` requires every image the
 * filmstrip offers to be local. The docs demos keep their remote DZIs
 * deliberately; that site is deployed and read online, and a live deep-zoom
 * demo is the library's headline capability.
 *
 * Two opt-in query parameters append entries for testing by hand at
 * whole-slide scale (see `large-image.ts`): `?largeImage[=WxH]` adds a
 * synthetic deep-zoom image, 100,000 x 80,000 px by default, and `?image=<url>`
 * (repeatable) adds any URL. Neither breaks the local-only rule: the synthetic
 * image's tiles are drawn in the page, so it makes no request at all, and
 * `?image=` is never passed by default or by any spec except with a local URL.
 */
const IMAGES: ImageSource[] = [
  {
    id: createImageId('landscape'),
    tileSource: './sample-data/landscape.png',
    label: 'Landscape',
  },
  {
    id: createImageId('portrait'),
    tileSource: './sample-data/portrait.png',
    label: 'Portrait',
  },
  {
    id: createImageId('wide'),
    // An OpenSeadragon tile-source object rather than a URL, so the E2E suite
    // opens the object form too (#83).
    tileSource: { type: 'image', url: './sample-data/wide.png' },
    label: 'Wide image',
  },
  {
    id: createImageId('tiled'),
    tileSource: './sample-data/tiled.dzi',
    label: 'Tiled (DZI)',
  },
  ...QUERY_IMAGES,
];

const CONTEXTS: AnnotationContext[] = [
  {
    id: 'ctx-1' as AnnotationContextId,
    label: 'Fracture',
    imageIds: [createImageId('landscape'), createImageId('portrait')],
    tools: [
      { type: 'line', maxCount: 3, countScope: 'per-image' },
      { type: 'rectangle', maxCount: 2 },
    ],
  },
  {
    id: 'ctx-2' as AnnotationContextId,
    label: 'Pneumothorax',
    tools: [
      { type: 'polyline', maxCount: 3 },
      { type: 'freeHandPath', maxCount: 3 },
      { type: 'circle', maxCount: 2 },
    ],
  },
  {
    id: 'ctx-3' as AnnotationContextId,
    label: 'General',
    tools: [
      { type: 'rectangle' },
      { type: 'circle' },
      { type: 'line' },
      { type: 'point' },
      // A visible defaultStyle so the harness dogfoods it reaching the
      // in-progress preview and vertex markers, not just the committed shape.
      { type: 'polyline', defaultStyle: { strokeColor: '#00e5ff', strokeWidth: 3 } },
      { type: 'freeHandPath' },
      { type: 'segmentationBrush' },
      // From a package outside osdlabel: see `tools` on the provider below.
      { type: 'ellipse' },
    ],
  },
  {
    // One mask per image: the brush's New mask control is disabled once it
    // exists, and a stroke may only refine it.
    id: 'ctx-4' as AnnotationContextId,
    label: 'Single mask',
    tools: [{ type: 'segmentationBrush', maxCount: 1, countScope: 'per-image' }],
  },
  {
    // A stroke past the cap coarsens the mask, up to 16x, instead of being
    // refused; the notice below says when it happened.
    id: 'ctx-5' as AnnotationContextId,
    label: 'Brush (coarsen)',
    tools: [{ type: 'segmentationBrush', brush: { maxDownsample: 16 } }],
  },
];

/** Tools the annotator does not ship. Module-level: the provider reads them once. */
const TOOLS = [ellipseTool];

/** Mask formats the import panel can read back in, beyond the canonical one. */
const MASK_CODECS = createMaskCodecRegistry(cocoRleCodec, cocoRleUncompressedCodec);

function AppContent() {
  const { uiState, contextState, annotationState, actions, activeImageId, fullscreenTargetRef } =
    useAnnotator();
  const [copyLabel, setCopyLabel] = createSignal('Copy JSON');
  const [activeCtxIdx, setActiveCtxIdx] = createSignal(0);
  const [exportedJson, setExportedJson] = createSignal('');
  const [showImportPanel, setShowImportPanel] = createSignal(false);
  const [importJsonText, setImportJsonText] = createSignal('');
  const [displayedCtxIds, setDisplayedCtxIds] = createSignal<AnnotationContextId[]>([]);

  createEffect(() => {
    actions.setDisplayedContexts(displayedCtxIds());
  });

  // Initialize contexts
  actions.setContexts(CONTEXTS);
  actions.setActiveContext(CONTEXTS[0]!.id);

  // Auto-assign first image to cell 0
  actions.assignImageToCell(0, IMAGES[0]!.id);

  // Test-only hooks consumed by E2E (auto-init-fabric.spec.ts). Exposes the
  // current serialized document and the live Fabric `customProperties` array so
  // the test can assert the `id` registration is correct and idempotent.
  (
    window as unknown as {
      __osdTest?: {
        serialize: () => ReturnType<typeof serialize>;
        fabricCustomProperties: () => string[];
      };
    }
  ).__osdTest = {
    serialize: () => serialize(annotationState),
    fabricCustomProperties: () => [...(FabricObject.customProperties ?? [])],
  };

  // `?record` only: the pointer recorder (see `pointer-recorder.ts`). The
  // React app installs the same at module load.
  installPointerRecorder({
    state: () => ({ uiState, contextState }),
    exportAnnotations: () => serialize(annotationState),
    actions,
  });

  const copyAnnotationsToClipboard = () => {
    const json = JSON.stringify(annotationState.byImage, null, 2);
    navigator.clipboard
      .writeText(json)
      .then(() => {
        setCopyLabel('Copied!');
        setTimeout(() => setCopyLabel('Copy JSON'), 1500);
      })
      .catch(() => {
        setCopyLabel('Failed');
        setTimeout(() => setCopyLabel('Copy JSON'), 1500);
      });
  };

  const handleExportJson = () => {
    const doc = serialize(annotationState);
    const json = JSON.stringify(doc, null, 2);
    setExportedJson(json);
  };

  /**
   * Exports osdlabel annotations with mask payloads re-encoded as COCO RLE, so
   * the codec path can be eyeballed by hand. Vector annotations are untouched.
   *
   * This is **not** a COCO dataset document — there are no `images`,
   * `annotations`, or `categories` sections. Assembling one from these
   * segmentations is the consumer's job.
   */
  const handleExportCoco = () => {
    const doc = serialize(annotationState, { maskCodec: cocoRleCodec });
    setExportedJson(JSON.stringify(doc, null, 2));
  };

  const openImportPanel = () => {
    setImportJsonText('');
    setShowImportPanel(true);
  };

  const confirmImport = () => {
    const json = importJsonText();
    if (!json.trim()) return;
    try {
      const parsed: unknown = JSON.parse(json);
      const { byImage, skipped } = deserialize(parsed, {
        maskCodecs: MASK_CODECS,
        tools: [ellipseDescriptor],
      });
      // A mask whose pixels cannot be decoded is dropped rather than failing
      // the import, so a silent partial load is possible unless this is checked.
      if (skipped.length > 0) {
        alert(
          `${skipped.length} annotation(s) could not be loaded:\n` +
            skipped.map((s) => `  ${s.id ?? '(no id)'}: ${s.reason}`).join('\n'),
        );
      }
      actions.loadAnnotations(byImage);
      setShowImportPanel(false);
      setImportJsonText('');
    } catch (err) {
      alert(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleContextChange = (e: Event) => {
    const select = e.target as HTMLSelectElement;
    const idx = parseInt(select.value, 10);
    setActiveCtxIdx(idx);
    actions.setActiveContext(CONTEXTS[idx]!.id);
    actions.setActiveTool(null);
  };

  const buttonStyle = {
    padding: '4px 12px',
    border: '1px solid #555',
    'border-radius': '4px',
    cursor: 'pointer',
    background: '#2a2a3e',
    color: '#fff',
    'font-size': '12px',
  };

  return (
    <div
      // Claim this element as the fullscreen target. <Annotator> does the same
      // with its own root; a hand-composed layout registers whichever element
      // wraps the annotator UI.
      ref={(el) => (fullscreenTargetRef.element = el)}
      style={{ width: '100vw', height: '100vh', display: 'flex', 'flex-direction': 'column' }}
    >
      {/* Top bar */}
      <div
        style={{
          padding: '8px 12px',
          background: '#1a1a2e',
          color: '#fff',
          display: 'flex',
          gap: '12px',
          'align-items': 'center',
          'font-family': 'system-ui, sans-serif',
          'font-size': '14px',
          'flex-shrink': '0',
          'flex-wrap': 'wrap',
        }}
      >
        <select
          value={activeCtxIdx()}
          onChange={handleContextChange}
          style={{
            padding: '4px 8px',
            'border-radius': '4px',
            border: '1px solid #555',
            background: '#2a2a3e',
            color: '#fff',
            'font-size': '13px',
          }}
        >
          {CONTEXTS.map((ctx, i) => (
            <option value={i}>{ctx.label}</option>
          ))}
        </select>

        <div
          data-testid="displayed-contexts-panel"
          style={{ display: 'flex', gap: '8px', 'align-items': 'center' }}
        >
          <span style={{ 'font-size': '12px', color: '#aaa' }}>Show:</span>
          {CONTEXTS.map((ctx) => (
            <label
              style={{
                display: 'flex',
                gap: '4px',
                'align-items': 'center',
                'font-size': '12px',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                data-testid={`display-ctx-${ctx.id}`}
                checked={displayedCtxIds().includes(ctx.id)}
                onChange={(e) => {
                  const checked = e.currentTarget.checked;
                  setDisplayedCtxIds((prev) =>
                    checked ? [...prev, ctx.id] : prev.filter((id) => id !== ctx.id),
                  );
                }}
              />
              {ctx.label}
            </label>
          ))}
        </div>

        <Toolbar />
        <ViewControls />

        <GridControls maxColumns={4} maxRows={4} />

        <div style={{ 'margin-left': 'auto', display: 'flex', gap: '6px' }}>
          <button onClick={copyAnnotationsToClipboard} style={buttonStyle}>
            {copyLabel()}
          </button>
          <button onClick={handleExportJson} style={buttonStyle}>
            Export JSON
          </button>
          <button data-testid="export-coco" onClick={handleExportCoco} style={buttonStyle}>
            Export COCO RLE
          </button>
          <button onClick={openImportPanel} style={buttonStyle}>
            Import JSON
          </button>
        </div>
      </div>

      {/* Body: Filmstrip + Grid */}
      <div style={{ display: 'flex', flex: '1', 'min-height': '0' }}>
        <Filmstrip images={IMAGES} position="left" />
        <div style={{ flex: '1', 'min-width': '0', 'min-height': '0' }}>
          <GridView
            columns={uiState.gridColumns}
            rows={uiState.gridRows}
            maxColumns={4}
            maxRows={4}
            images={IMAGES}
          />
        </div>
      </div>

      {/* Status bar */}
      <StatusBar imageId={activeImageId()} showFps={true} />

      {/* Hidden, reactive serialization of all annotations — a stable hook for
          E2E assertions on geometry (type/point counts) without clipboard. */}
      <div data-testid="annotations-json" style={{ display: 'none' }}>
        {JSON.stringify(annotationState.byImage)}
      </div>

      {/* JSON import panel */}
      {showImportPanel() && (
        <div
          style={{
            position: 'fixed',
            bottom: '40px',
            left: '10px',
            width: '400px',
            'max-height': '340px',
            background: '#1a1a2e',
            border: '1px solid #555',
            'border-radius': '8px',
            padding: '8px',
            'z-index': '1000',
            display: 'flex',
            'flex-direction': 'column',
            gap: '6px',
          }}
        >
          <div
            style={{ display: 'flex', 'justify-content': 'space-between', 'align-items': 'center' }}
          >
            <span style={{ color: '#fff', 'font-size': '12px', 'font-weight': 'bold' }}>
              Import JSON
            </span>
            <button
              onClick={() => setShowImportPanel(false)}
              style={{
                background: 'none',
                border: 'none',
                color: '#aaa',
                cursor: 'pointer',
                'font-size': '14px',
              }}
            >
              X
            </button>
          </div>
          <textarea
            placeholder="Paste exported JSON here..."
            value={importJsonText()}
            onInput={(e) => setImportJsonText(e.currentTarget.value)}
            style={{
              width: '100%',
              height: '240px',
              background: '#111',
              color: '#0f0',
              border: '1px solid #333',
              'border-radius': '4px',
              padding: '6px',
              'font-family': 'monospace',
              'font-size': '11px',
              resize: 'none',
              'box-sizing': 'border-box',
            }}
          />
          <div style={{ display: 'flex', gap: '6px', 'justify-content': 'flex-end' }}>
            <button onClick={() => setShowImportPanel(false)} style={buttonStyle}>
              Close
            </button>
            <button
              onClick={confirmImport}
              style={{ ...buttonStyle, background: '#1a5c2a', 'border-color': '#2a8a3e' }}
            >
              Confirm
            </button>
          </div>
        </div>
      )}

      {/* JSON export panel */}
      {exportedJson() && (
        <div
          style={{
            position: 'fixed',
            bottom: '40px',
            right: '10px',
            width: '400px',
            'max-height': '300px',
            background: '#1a1a2e',
            border: '1px solid #555',
            'border-radius': '8px',
            padding: '8px',
            overflow: 'auto',
            'z-index': '1000',
          }}
        >
          <div
            style={{ display: 'flex', 'justify-content': 'space-between', 'margin-bottom': '4px' }}
          >
            <span style={{ color: '#fff', 'font-size': '12px', 'font-weight': 'bold' }}>
              Exported JSON
            </span>
            <button
              onClick={() => setExportedJson('')}
              style={{
                background: 'none',
                border: 'none',
                color: '#aaa',
                cursor: 'pointer',
                'font-size': '14px',
              }}
            >
              X
            </button>
          </div>
          <textarea
            data-testid="exported-json"
            value={exportedJson()}
            onInput={(e) => setExportedJson(e.currentTarget.value)}
            style={{
              width: '100%',
              height: '240px',
              background: '#111',
              color: '#0f0',
              border: 'none',
              'border-radius': '4px',
              padding: '6px',
              'font-family': 'monospace',
              'font-size': '11px',
              resize: 'none',
            }}
          />
        </div>
      )}
    </div>
  );
}

// Example DOM-decoration content payload. `content` is stable config; any
// dynamic data should be read reactively inside the rendered component.
interface BadgeContent {
  readonly annotationId: string;
  readonly label: string;
}

// A consumer-authored provider: one interactive DOM badge per annotation,
// anchored above the annotation's centroid.
const domBadgeProvider: DecorationProvider<OsdFields> = ({ annotations, geometries }) =>
  annotations.map(
    (ann): DomDecoration => ({
      type: 'dom',
      id: `badge:${ann.id}`,
      relatedAnnotationIds: [ann.id],
      anchor: geometryMathFor(geometries).centroid(ann.geometry),
      offset: { x: 0, y: -28 },
      placement: 'bottom',
      content: { annotationId: ann.id, label: ann.label ?? ann.toolType } satisfies BadgeContent,
    }),
  );

// A consumer-authored cell-anchored ("HUD") provider: a fixed readout pinned to
// the top-right corner of the cell's viewport, unaffected by pan/zoom/rotate/flip.
// Emits nothing until the cell holds at least two line annotations.
// Lengths go through `measureLength`, so on an anisotropic image the ratio
// agrees with the lines' own `L:` labels (#187).
const lineRatioHudProvider: DecorationProvider<OsdFields> = ({ annotations, pixelSpacing }) => {
  const lines = annotations.filter((ann) => ann.geometry.type === 'line');
  const first = lines[0];
  const second = lines[1];
  if (!first || !second) return [];
  const l1 = measureLength(first.geometry, pixelSpacing).value;
  const l2 = measureLength(second.geometry, pixelSpacing).value;
  if (l1 === 0 || l2 === 0) return [];
  return [
    {
      type: 'text',
      id: 'hud:ratio',
      relatedAnnotationIds: [first.id, second.id],
      anchorSpace: 'cell',
      anchor: { x: 1, y: 0 },
      placement: 'top-right',
      offset: { x: -8, y: 8 },
      text: `L1/L2 ratio: ${(l1 / l2).toFixed(2)}\nL2/L1 ratio: ${(l2 / l1).toFixed(2)}`,
    } satisfies TextDecoration,
  ];
};

function App() {
  const [notice, setNotice] = createSignal<string | null>(null);
  return (
    <AnnotatorProvider
      tools={TOOLS}
      // The brush's pixel cap and what to do when a stroke exceeds it. The
      // stroke is abandoned whole and nothing on screen changes, so this
      // callback is the only chance to say why — a harness that omits it is
      // showing consumers a silent failure.
      brushOptions={{
        ...(BRUSH_MAX_PIXELS !== undefined ? { maxCells: BRUSH_MAX_PIXELS } : {}),
        onCapacityExceeded: (error) => {
          console.warn('osdlabel: brush stroke exceeded its pixel cap', error);
          alert(`Stroke too large: ${error.message}`);
        },
        // A coarsened mask lost resolution: say so, as a host should.
        onCoarsen: ({ from, to }) => setNotice(coarsenNotice(from, to)),
      }}
      renderDomDecoration={(decoration) => {
        const content = decoration.content as BadgeContent;
        return (
          <button
            type="button"
            data-osdlabel-test="dom-badge"
            style={{
              background: '#9c27b0',
              color: '#fff',
              border: 'none',
              'border-radius': '4px',
              padding: '2px 8px',
              'font-size': '12px',
              cursor: 'pointer',
              'box-shadow': '0 1px 3px rgba(0,0,0,0.4)',
            }}
            onClick={() => console.log('DOM decoration clicked for', content.annotationId)}
          >
            ★ {content.label}
          </button>
        );
      }}
      onAnnotationsChange={(anns) => console.log('Annotations changed:', anns.length, 'total')}
      onConstraintChange={(status) => console.log('Constraint status changed:', status)}
      testMode={true}
      defaultPixelSpacing={{ x: 1, y: 1, unit: 'px' }}
      decorationProviders={[
        withSelectionEmphasis(
          createMeasurementProvider({ area: true, perimeter: true, length: true, radius: true }),
          {
            selectedTextStyle: { zIndex: 10, background: 'rgba(33, 150, 243, 0.9)', color: '#fff' },
            selectedLineStyle: { stroke: '#2196f3', strokeWidth: 3 },
          },
        ),
        withSelectionEmphasis(createLabelProvider(), {
          selectedTextStyle: { zIndex: 10, background: 'rgba(33, 150, 243, 0.9)', color: '#fff' },
        }),
        withSelectionEmphasis(
          createDistanceProvider({
            pair: (annotations) => {
              const points = annotations.filter((a) => a.geometry.type === 'point');
              const pairs = [];
              for (let i = 0; i < points.length - 1; i += 2) {
                pairs.push({ a: points[i]!, b: points[i + 1]! });
              }
              return pairs;
            },
          }),
          {
            selectedLineStyle: { stroke: '#2196f3', strokeWidth: 3 },
            selectedTextStyle: { zIndex: 10, background: 'rgba(33, 150, 243, 0.9)', color: '#fff' },
          },
        ),
        domBadgeProvider,
        lineRatioHudProvider,
      ]}
    >
      <AppContent />
      <Show when={notice()}>
        <div
          data-testid="brush-coarsen-notice"
          style={{
            position: 'fixed',
            bottom: '12px',
            left: '12px',
            padding: '6px 10px',
            background: '#ff9800',
            color: '#000',
            'border-radius': '4px',
            'z-index': 1000,
          }}
        >
          {notice()}
        </div>
      </Show>
    </AnnotatorProvider>
  );
}

const root = document.getElementById('app');
if (root) {
  render(() => <App />, root);
}
