---
title: Full Documentation (LLM)
description: Complete osdlabel documentation in a single page for LLM consumption
sidebar:
  hidden: true
---

# Installation

## Install the package

Choose the package that matches your framework:

### SolidJS

<PackageManagers pkg="@osdlabel/solid" pkgManagers={['npm', 'pnpm', 'yarn', 'bun', 'deno']} />

### React

<PackageManagers pkg="@osdlabel/react" pkgManagers={['npm', 'pnpm', 'yarn', 'bun', 'deno']} />

Both framework packages re-export everything from the core `osdlabel` package, so you only need one install.

_Note: If you are building a custom UI or using a different framework, you can install the underlying packages individually (e.g., `@osdlabel/annotation`, `@osdlabel/fabric-osd`, `osdlabel`). See [Packages & Architecture](/osdlabel/guides/packages-and-architecture/) for details._

## Bundler setup

osdlabel is an ESM-only package. The `@osdlabel/solid` package comes pre-compiled with SolidJS optimized JavaScript, so your bundler does not need to handle its JSX. The `@osdlabel/react` package ships as standard ESM.

## TypeScript

osdlabel ships with full TypeScript declarations. No `@types` packages needed.

## Next steps

See the [Quick Start](/osdlabel/getting-started/quick-start/) guide to create your first annotator.

---

# Quick Start

This guide walks you through setting up a minimal annotation interface with osdlabel. The examples use SolidJS (`@osdlabel/solid`); the React equivalents (`@osdlabel/react`) have identical APIs — just swap the import package and use `createRoot` instead of `render`.

<MinimalViewerDemoWrapper />

## 1. Define your images

Create an array of `ImageSource` objects. Each image needs a unique branded ID and a URL (DZI or standard image).

```tsx

const images: ImageSource[] = [
  {
    id: createImageId('sample-1'),
    tileSource: 'https://openseadragon.github.io/example-images/highsmith/highsmith.dzi',
    label: 'Highsmith',
  },
  {
    id: createImageId('sample-2'),
    tileSource: 'https://openseadragon.github.io/example-images/duomo/duomo.dzi',
    label: 'Duomo',
  },
];
```

`tileSource` can also be any tile source OpenSeadragon's `viewer.open()` accepts, instead of a URL. That covers an options object for IIIF, Zoomify or TMS, an image that should not build a pyramid, an inline DZI descriptor, or a `TileSource` instance:

```ts
{
  id: createImageId('photo'),
  tileSource: { type: 'image', url: '/photos/large.jpg', buildPyramid: false },
}
```

A URL ending in a common image extension (`.png`, `.jpg`, …) opens as a single image, and any other URL is handed to OpenSeadragon as is. Objects are compared by value, so re-creating an equal one on a re-render does not reload the image, and OpenSeadragon is given a copy, so the object you pass is never modified. A function inside it, such as a custom `getTileUrl`, or a `TileSource` instance compares by identity; keep those stable, or the image reloads whenever they change.

## 2. Define annotation contexts

Contexts define which tools are available and their constraints. Each context represents a labelling task (e.g., marking a specific pathology).

```tsx

const contexts: AnnotationContext[] = [
  {
    id: createAnnotationContextId('default'),
    label: 'Default',
    tools: [
      { type: 'rectangle' },
      { type: 'circle' },
      { type: 'line' },
      { type: 'point' },
      { type: 'polyline' },
      { type: 'freeHandPath' },
    ],
  },
];
```

## 3. Render the Annotator

The `Annotator` component provides a complete annotation interface with toolbar, grid view, filmstrip, and status bar.

```tsx

function App() {
  return (
    <div style={{ width: '100vw', height: '100vh' }}>
      <Annotator
        images={images}
        contexts={contexts}
        filmstripPosition="left"
        maxGridSize={{ columns: 4, rows: 4 }}
        showGridControls
        showFilmstrip
        showViewControls
        showFps
        onAnnotationsChange={(annotations) => {
          console.log('Annotations:', annotations.length);
        }}
      />
    </div>
  );
}

render(() => <App />, document.getElementById('app')!);
```

The `Annotator` registers the Fabric `id` custom property automatically when its viewer mounts, so there's no setup call to remember. (`initFabricModule()` is still exported and idempotent if you build Fabric objects yourself before any viewer exists — see [Serialization](/osdlabel/guides/serialization/).)

## 4. What you get

The `Annotator` component provides a standard layout using the following built-in components:

- **Toolbar** — Tool selector that respects context constraints, showing which tools are available and their usage counts
- **Grid View** — One or more image viewers in a configurable grid
- **Filmstrip** — Sidebar for assigning images to grid cells
- **Status Bar** — Shows the active context, tool, and annotation count
- **Grid Controls** — Optional visual selector for resizing the grid (Table Selector)
- **Context Switcher** — Optional dropdown for switching between different annotation tasks

All these components are also available individually for building custom layouts with `AnnotatorProvider`.

## 5. Interact with annotations

Click on a drawing tool in the toolbar (or press a keyboard shortcut like `r` for rectangle), then draw on the image. Annotations can be selected, moved, resized, and rotated after creation.

Use `Ctrl`/`Cmd` + drag to pan, and `Ctrl`/`Cmd` + scroll to zoom while in annotation mode.

## Next steps

- Learn about [Core Concepts](/osdlabel/getting-started/concepts/) — coordinate systems, the overlay model, and branded types
- See the [Annotation Contexts](/osdlabel/guides/annotation-contexts/) guide for constraint configuration
- Explore [Multiple Annotation Contexts](/osdlabel/examples/multiple-contexts/) for a complex real-world setup
- Build a custom UI with the [Custom Toolbar](/osdlabel/examples/custom-toolbar/) example

---

# Core Concepts

## Architecture overview

`osdlabel` is built as a layered monorepo, ensuring that the core data model and generic utilities have **zero framework dependencies**. The architecture is composed of three main layers:

1. **OpenSeaDragon** — Manages the DZI/tiled image viewer, handling pan, zoom, and tile loading
2. **Fabric.js overlay** — A transparent Fabric.js canvas positioned on top of each OSD viewer, synchronized on every animation frame (via `@osdlabel/fabric-osd`)
3. **Framework UI layer** — State management, hooks, and components that drive the UI, tool selection, constraints, and annotation data. Official bindings are provided for both SolidJS (`@osdlabel/solid`) and React (`@osdlabel/react`)

For full details on how the packages are split, see the [Packages & Architecture](/osdlabel/guides/packages-and-architecture/) guide.

The overlay's job is to compute a `viewportTransform` matrix that maps **image-space** coordinates to **screen-space**, so annotations stored in image pixels render correctly at any zoom level.

## Coordinate systems

osdlabel uses four coordinate systems:

| System            | Origin                       | Units                    | Usage                             |
| ----------------- | ---------------------------- | ------------------------ | --------------------------------- |
| **Image-space**   | Top-left of full-res image   | Pixels                   | Annotation geometry storage       |
| **OSD Viewport**  | Top-left of viewport         | Image width = 1.0        | OSD internal calculations         |
| **Screen-space**  | Top-left of browser viewport | CSS pixels               | Mouse events, element positioning |
| **Fabric canvas** | Same as screen-space         | CSS pixels (transformed) | Rendering via `viewportTransform` |

All annotation geometry (`Geometry` type) is stored in **image-space**. You never need to convert coordinates manually — the overlay handles the transform between image-space and screen-space automatically.

## Branded ID types

osdlabel uses TypeScript branded types for IDs to prevent accidental mixing:

```ts
type AnnotationId = string & { readonly __brand: unique symbol };
type ImageId = string & { readonly __brand: unique symbol };
type AnnotationContextId = string & { readonly __brand: unique symbol };
```

You cannot pass a plain `string` where a branded ID is expected. Use the factory functions:

```ts

const imageId = createImageId('my-image');
const annotationId = createAnnotationId('ann-1');
const contextId = createAnnotationContextId('ctx-1');
```

## Annotation contexts

A context represents a single annotation task — for example, "mark fractures" or "outline pneumothorax." Each context defines:

- **Label** — Human-readable name
- **Tools** — Which drawing tools are available, optionally with count limits
- **Image scoping** — Optionally restrict the context to specific images
- **Count scope** — Whether limits apply per-image or globally

Only one context is active at a time. Switching contexts changes which tools are available in the toolbar.

## The overlay model

Each grid cell contains an OpenSeaDragon viewer with a `FabricOverlay` on top. The overlay operates in two modes:

- **Navigation mode** — OSD handles all mouse input (pan/zoom). Fabric is display-only.
- **Annotation mode** — Fabric handles mouse input (draw/select/edit). OSD navigation is disabled, except for `Ctrl`/`Cmd`+drag (pan) and `Ctrl`/`Cmd`+scroll (zoom).

The active cell is in annotation mode; all other cells are in navigation mode.

## Decorations

**Decorations** are derived, read-only visuals — labels, computed measurements (area, perimeter, length, radius), and connector lines — that osdlabel renders on top of your annotations. They are not part of state and are not serialized; they are recomputed from current annotations on every relevant change by _providers_, pure functions you supply via the `decorationProviders` prop on `<Annotator>`. Built-in providers cover the common cases (per-annotation labels, measurements, distance between pairs), and you can compose multiple providers or write your own. Pair decorations with `defaultPixelSpacing` (or per-image `ImageSource.pixelSpacing`) to render measurements in physical units like millimeters instead of pixels.

See the [Decorations guide](/osdlabel/guides/decorations/) for the full mental model and the [Measurements guide](/osdlabel/guides/measurements/) for pixel-spacing calibration.

## State management

osdlabel uses three state slices, managed by framework-agnostic pure reducers in the `osdlabel` core package:

| State slice         | Contents                                                                         |
| ------------------- | -------------------------------------------------------------------------------- |
| **AnnotationState** | All annotations organized by image ID                                            |
| **UIState**         | Active tool, active cell, grid dimensions, grid assignments, selected annotation |
| **ContextState**    | Available contexts and the active context ID                                     |

State is accessed via the `useAnnotator()` hook and mutated through named action functions. Components never modify state directly.

- **SolidJS** (`@osdlabel/solid`) — Uses `createStore` + `produce` for fine-grained reactive updates
- **React** (`@osdlabel/react`) — Uses Immer `produce` in a small external store, read through `useSyncExternalStore` and provided with React Context

---

# Packages & Architecture

`osdlabel` is decomposed into a layered monorepo with clear dependency boundaries. This architecture ensures that core logic remains framework-agnostic while providing fully-integrated UI layers for both SolidJS and React.

## Packages

### `@osdlabel/annotation`

Pure annotation data model with **zero framework dependencies**.

- Contains branded ID types (`AnnotationId`, `ImageId`), geometry discriminated unions, the generic `Annotation<E>` type, and basic sanitization utilities.
- Pluggable serialization system (`createAnnotationValidator`, `ExtensionValidator<E>`).
- Depends only on `@standard-schema/spec` (types-only).

### `@osdlabel/viewer-api`

Viewer state types with **zero framework dependencies**.

- Contains types like `CellTransform`, `UIState`, and `KeyboardShortcutMap`.
- Depends only on `@osdlabel/annotation`.

### `@osdlabel/annotation-context`

Annotation context, constraints, and scoping logic.

- Defines `AnnotationContext`, `ToolConstraint`, and the `ContextFields` extension interface.
- Contains validation and scoping utilities.
- Depends only on `@osdlabel/annotation`.

### `@osdlabel/validation`

Valibot schema implementations for rigorous data validation.

- Implements the Standard Schema interface for annotation types (`GeometrySchema`, `PointSchema`, `BaseAnnotationSchema`).
- Depends on `@osdlabel/annotation` and `valibot`.

### `@osdlabel/mask`

Raster mask storage and codecs, with **zero dependencies** — including on `@osdlabel/annotation`. It is the codec layer, deliberately unaware of annotations.

- The `MaskBuffer` interface and its `BoundedDenseMaskBuffer` implementation: a dense buffer over the painted bounding box, grown on demand and capped by `maxCells`.
- Stroke rasterization (`stampCircle`, `strokeSegment`) and the `MaskSnapshot` / `MaskRegion` value types.
- `MaskRaster`, the read-only, storage-agnostic view every reader and codec goes through (`forEachSpan` with an optional window, `forEachCheckedSpan`, `forEachLevel0Span`), with dense and run-length implementations. A mask may be stored at a power-of-two downsample, its box and geometry still in image pixels; the [grid conventions](/osdlabel/guides/serialization/#masks-at-a-downsample) are shared by every reader and writer.
- The canonical encoding (`encodeCanonical`, `decodeCanonical`) that annotator state always holds. A mask's box is capped at 64 Mi cells, by the schema, on decode and on write.
- The `MaskCodec` extension point and the built-in COCO codecs (`cocoRleCodec`, `cocoRleUncompressedCodec`, `cocoBbox`, `cocoArea`), verified byte-for-byte against `pycocotools`.
- The types and functions you need for painting, exporting, and writing a codec are re-exported by `osdlabel`, `@osdlabel/solid`, and `@osdlabel/react`; the lower-level run-length helpers (`toRuns`, `snapshotToCocoCounts`, `encodeCocoCountsString`, …) are available from `@osdlabel/mask` directly. See the [Segmentation Brush guide](/osdlabel/guides/segmentation-brush/).

### `@osdlabel/fabric-annotations`

Fabric.js annotation tools and utilities, completely **SolidJS-agnostic and OSD-agnostic**.

- Contains all tool implementations (`RectangleTool`, `CircleTool`, `FreeHandPathTool`, etc.).
- Defines the `ToolOverlay` interface and `FabricFields` extension interface.
- Depends on `@osdlabel/annotation`, `@osdlabel/annotation-context`, `@osdlabel/viewer-api`, and `fabric`.

### `@osdlabel/decoration`

Declarative annotation decorations and calibrated geometry math, with **zero framework dependencies**.

- Decoration data model (`TextDecoration`, `LineDecoration`), provider contract (`DecorationProvider<E>`), and `composeProviders`.
- Built-in providers (`createMeasurementProvider`, `createLabelProvider`, `createDistanceProvider`) plus the `withSelectionEmphasis` wrapper.
- Geometry math (`area`, `perimeter`, `length`, `radius`, `distance`, `centroid`, `midpoint`, `boundingBox`) and physical-unit utilities (`measureDistance`, `measureLength`, `measurePerimeter` — per-axis, so correct on anisotropic images — plus `toPhysicalLength`, `toPhysicalArea`, `formatMeasurement`).
- Depends only on `@osdlabel/annotation` and `@osdlabel/viewer-api` (for `PixelSpacing`). Re-exported in full by `osdlabel`, `@osdlabel/solid`, and `@osdlabel/react`. See the [Decorations guide](/osdlabel/guides/decorations/).

### `@osdlabel/fabric-osd`

The overlay bridge connecting Fabric.js and OpenSeaDragon.

- Implements the `FabricOverlay` class, handling coordinate transformations and pointer event routing.
- **SolidJS-agnostic**.
- Depends on the core packages, `fabric`, and `openseadragon`.

### `osdlabel`

Framework-agnostic shared logic layer.

- Contains the `OsdAnnotation` composed type, serialization (`serialize`/`deserialize`), pure action reducers (`applyAnnotationAction`, `applyUIAction`, `applyContextAction`), constraint computation, keyboard mapping, and tool factory.
- Has a second entry point, [`osdlabel/core`](#without-a-dom-tests-and-servers), with the part that needs no DOM.
- **No framework dependencies** — works with both SolidJS `produce()` and Immer `produce()`.

### `@osdlabel/solid`

SolidJS annotator UI layer.

- Re-exports everything from `osdlabel` plus SolidJS-specific state stores (using `createStore` + `produce`), hooks (`useAnnotator`, `useConstraints`, `useKeyboard`), and components (`Annotator`, `ViewerCell`, `Toolbar`, etc.).
- Depends on `osdlabel` + `solid-js`.

### `@osdlabel/react`

React annotator UI layer.

- Re-exports everything from `osdlabel` plus React-specific state management (Immer-based reducers applied by a small external store, read through `useSyncExternalStore` and provided with React Context), hooks, and components with full parity to the SolidJS package.
- Depends on `osdlabel` + `react` + `immer`.

---

## Import structure

For most applications, importing from the framework-specific package (`@osdlabel/solid` or `@osdlabel/react`) is the quickest way to get started. Both re-export everything from `osdlabel`.

:::tip[Import rule]
**Import every public type and value from the single umbrella package you're already using** (`@osdlabel/solid`, `@osdlabel/react`, or `osdlabel`). Commonly-needed types such as `ImageId`, `AnnotationId`, and `ImageSource` physically live in lower-level subpackages (`@osdlabel/viewer-api`, `@osdlabel/annotation`), so importing them from those paths only resolves when the subpackage is a **direct dependency** of your app. The umbrella re-exports them all — sticking to it avoids "cannot find module" errors and keeps your dependency list to one package. Reach for direct subpackage imports (below) only when you've added that subpackage as an explicit dependency for a custom UI layer. The one exception is code that runs without a browser: see [Without a DOM](#without-a-dom-tests-and-servers).
:::

### 1. Framework package (recommended)

```ts
// SolidJS

// React

```

### 2. Direct package imports

For advanced usage or building a custom UI layer, import from the granular packages directly.

```ts

```

## Without a DOM: tests and servers

Importing `osdlabel`, `@osdlabel/react` or `@osdlabel/solid` loads OpenSeadragon, which reads `document` as it loads. In plain Node that throws `document is not defined`. For a unit test of your save or validation logic, or for server code, import from these instead:

| Entry point                                      | Loads                                           | Has                                                                                                                                                                                                     |
| ------------------------------------------------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `osdlabel/core`                                  | no Fabric, no OpenSeadragon, no UI framework    | Types and ID factories, initial state, reducers, constraints, `serialize` / `serializeDocument` / `deserialize`, validation schemas, keyboard mapping, decoration providers, geometry math, mask codecs |
| `@osdlabel/react/state`, `@osdlabel/solid/state` | the framework and Fabric, but not OpenSeadragon | `createAnnotatorStore`, `AnnotatorProvider`, `useAnnotator`                                                                                                                                             |
| `@osdlabel/react/hooks`, `@osdlabel/solid/hooks` | the same                                        | `useConstraints`, `useFullscreen`, `useKeyboard`                                                                                                                                                        |

They hold the same functions and classes as the main entries, not copies. Your app can import `osdlabel` while its tests import `osdlabel/core`, and `error instanceof SerializationError` holds across the two. With a strict package manager such as pnpm, add `osdlabel` to your own dependencies to import from it.

A test needs no jsdom and no mocks:

```ts

  applyAnnotationAction,
  createInitialAnnotationState,
  deserialize,
  serializeDocument,
} from 'osdlabel/core';

test('a saved document loads again', () => {
  const state = createInitialAnnotationState();
  applyAnnotationAction(state, { type: 'ADD_ANNOTATION', payload: savedAnnotation });

  const json = JSON.stringify(serializeDocument(state));

  const { byImage } = deserialize(JSON.parse(json));
  assert.ok(byImage[savedAnnotation.imageId]?.[savedAnnotation.id]);
});
```

What to know before relying on it:

- **`osdlabel/core` leaves out what needs Fabric, OpenSeadragon or the page.** Import these from the main entries:
  - the Fabric tools and helpers, and the tool factory (`createAnnotationTool`, the `process…` functions, `enableObjectModifiedCommits`);
  - `createAnnotationFromGeometry`, which builds a Fabric object. In a test, start from a document you saved earlier. Masks have no such limit: `createMaskAnnotation` is in `osdlabel/core`;
  - the overlay (`FabricOverlay`, `DecorationLayer`, the drag controls) and `enableLiveDecorationUpdates`;
  - mask drawing: the mask styling functions, `MaskObjectCache`, `displayBudget`, `buildSegmentationBrushConfig`, and the types `BrushOptions`, `MaskStyle` and `CoarsenEvent`;
  - the fullscreen, popover placement and button focus helpers.
- **The components are not included.** `Annotator`, `ViewerCell`, `Toolbar` and the rest still need a browser, so mount them on the client only. [React & SSR](/osdlabel/guides/react-and-ssr/#server-side-rendering-nextjs-remix-) shows how. `AnnotatorProvider` with your own components below it does render on a server. With React Server Components, import it from a `'use client'` file; `osdlabel/core` works in either kind.
- **To test what depends on an annotator's state**, make one with `createAnnotatorStore` from a binding's `/state` entry point. See [Testing with no viewer](/osdlabel/guides/state-and-hooks/#testing-with-no-viewer).
- **In Node, `solid-js` resolves to its server build**, where nothing is reactive. A store's `constraintStatus()` still answers correctly, because it is computed when read, but effects do not run, and the deprecated `createConstraintStatus` computes once and does not follow later writes. To test those, run the test with `node --conditions=browser` to get the build a browser uses.
- **TypeScript:** `osdlabel/core` resolves with `moduleResolution` set to `bundler`, `node16`, `nodenext` or the older `node`. The bindings' sub-paths need `bundler`, `node16` or `nodenext`. A project without the `DOM` lib also needs `skipLibCheck: true`, because the annotation types refer to Fabric's declarations, which use DOM types.

---

# Components

osdlabel provides a set of UI components that you can compose to build your annotation interface. All components must be used within an `AnnotatorProvider`. The examples below use SolidJS (`@osdlabel/solid`); the React equivalents (`@osdlabel/react`) have identical APIs.

## Main components

### Annotator

The `Annotator` component is an all-in-one solution that includes a toolbar, grid view, filmstrip, and status bar. It's the quickest way to get started if you want a complete, out-of-the-box layout.

```tsx

<Annotator
  images={images}
  contexts={contexts}
  showContextSwitcher={true}
  filmstripPosition="left"
  onAnnotationsChange={(anns) => console.log(anns.length)}
/>;
```

### AnnotatorProvider

The `AnnotatorProvider` is the context provider that manages all state stores. Use this when you want to build a custom layout instead of using the default `Annotator`.

```tsx

<AnnotatorProvider onAnnotationsChange={(anns) => saveAnnotations(anns)}>
  <Toolbar />
  <GridView columns={2} rows={1} maxColumns={4} maxRows={4} images={images} />
  <StatusBar imageId={activeImageId()} />
</AnnotatorProvider>;
```

Both also accept `fullscreenTarget`, naming the element the fullscreen toggle should display (an element or a getter). It defaults to whatever claimed `fullscreenTargetRef` on the context — the `Annotator` root, or your own wrapper in a custom layout. `Annotator` and `ViewControls` additionally take `showFullscreenControl` to hide the toggle. See [Fullscreen](/osdlabel/guides/basic-controls/#fullscreen).

Both also accept `store`, a store you created with `createAnnotatorStore`, so that code outside the annotator can read and write its state, and the state outlives it. See [Owning the store](/osdlabel/guides/state-and-hooks/#owning-the-store).

Both `Annotator` and `AnnotatorProvider` accept two decoration-related props: `decorationProviders` (a `readonly DecorationProvider<OsdFields>[]` composed in array order) and `defaultPixelSpacing` (a fallback `PixelSpacing` used when an `ImageSource` does not specify its own). See the [Decorations](/osdlabel/guides/decorations/) and [Measurements](/osdlabel/guides/measurements/) guides for usage.

## Viewers & Grid

### ViewerCell

A single OpenSeaDragon viewer with a Fabric.js overlay. This is the core rendering component. Used internally by `GridView`, but can be used directly for custom layouts.

```tsx

```

### GridView

A configurable MxN grid layout of `ViewerCell` components.

```tsx

<GridView columns={2} rows={2} maxColumns={4} maxRows={4} images={images} />;
```

## UI Controls

### Toolbar

A tool selector that respects the active context's constraints and shows available tools with count indicators.

```tsx

```

### Filmstrip

A thumbnail sidebar for assigning images to grid cells. Clicking a thumbnail assigns that image to the active cell — or clears the cell, if it is the image that cell is already showing. See [Viewer grid](/osdlabel/guides/viewer-grid/) for the border states that tell the two apart.

```tsx

<Filmstrip images={images} position="left" />;
```

### StatusBar

Displays the active context, tool, and annotation count for the current image. `<Annotator>` renders one below the viewer; pass `showStatusBar={false}` to leave it out. `contextLabel` (default `'Context'`) and `noContextLabel` (default `'No context'`) change its context wording; `<Annotator>` takes the same two props and uses `contextLabel` for its context switcher too.

```tsx

<StatusBar imageId={activeImageId()} />;
```

### ContextSwitcher

A dropdown for switching between available annotation contexts.

```tsx

<ContextSwitcher label="Task:" />;
```

### GridControls

UI controls for adjusting grid dimensions (columns and rows).

```tsx

<GridControls maxColumns={4} maxRows={4} />;
```

Its popover opens down and to the right of the button. When that would be cut off, by the window or by a container of yours that hides overflow (a toolbar slot near a right edge, say), it opens leftward instead, lined up with the button's right edge. The choice is made each time it opens, so you can place the control anywhere in your toolbar. `choosePopoverAlignment` and `getHorizontalClipBounds` are exported if you build a similar dropdown of your own.

---

# State Management & Hooks

osdlabel uses a reactive state model with framework-agnostic pure reducers. State is managed via context providers and accessed through custom hooks. The examples below use SolidJS (`@osdlabel/solid`); the React equivalents (`@osdlabel/react`) have identical APIs.

## State Architecture

osdlabel uses three internal state slices:

| Store               | Contents                                                                         |
| ------------------- | -------------------------------------------------------------------------------- |
| **AnnotationState** | All annotations organized by image ID                                            |
| **UIState**         | Active tool, active cell, grid dimensions, grid assignments, selected annotation |
| **ContextState**    | Available contexts and the active context ID                                     |

All of these stores are provided to the component tree via the `AnnotatorProvider`. To read or write them from outside it, [own the store](#owning-the-store).

## `useAnnotator`

The primary hook for accessing all annotation state and actions. Must be used within an `AnnotatorProvider`.

```ts

function MyComponent() {
  const { annotationState, uiState, actions } = useAnnotator();

  // Read state
  console.log('Active tool:', uiState.activeTool);

  // Mutate state using actions
  return (
    <button onClick={() => actions.setActiveTool('rectangle')}>
      Select Rectangle Tool
    </button>
  );
}
```

### Mutating State

You **must never** modify the stores directly. All mutations must go through the provided `actions` object returned by `useAnnotator()`.

The `actions` object provides methods for:

- **Annotations**: `addAnnotation`, `updateAnnotation`, `updateAnnotations` (several annotations of one image, as one change), `deleteAnnotation`, `convertAnnotation`, `loadAnnotations`
- **UI**: `setActiveTool`, `setActiveCell`, `setSelectedAnnotation`, `assignImageToCell`, `unassignImageFromCell`, `setGridDimensions`
- **Contexts**: `setContexts`, `setActiveContext`, `setDisplayedContexts`

Actions apply their writes immediately, so an action sees what the actions before it wrote, even inside one event handler: `addAnnotation(circle)` followed by `convertAnnotation(circle.id, imageId)` converts the new circle in both bindings.

### Reading the latest state in React

In React, the `annotationState`, `uiState`, `contextState` and `constraintStatus` that `useAnnotator()` returns are the values the component last rendered with, so inside an event handler they do not yet include writes the same handler just made. Code that runs outside render and needs those writes — an event handler that issues an action and then reads state, or a long-lived listener — reads `store` instead:

```tsx

type NewAnnotation = Omit<OsdAnnotation, 'createdAt' | 'updatedAt'>;

function AddAndCheck({ annotation }: { annotation: NewAnnotation }) {
  const { actions, store } = useAnnotator();
  const onClick = () => {
    actions.addAnnotation(annotation);
    // Already counts the annotation just added; `constraintStatus` will once React re-renders.
    const { enabled } = store.getConstraintStatus()[annotation.toolType];
    console.log('Room for another:', enabled);
  };
  return <button onClick={onClick}>Add</button>;
}
```

`store.getSnapshot()` returns `{ annotationState, uiState, contextState }` as of the latest write, and `store.getConstraintStatus()` the constraint status of that snapshot. Render code should keep using the values from `useAnnotator()`. Solid needs no equivalent: its stores are already live.

Because the store is read through `useSyncExternalStore`, an action dispatched inside `startTransition` renders synchronously rather than as a transition.

## Owning the store

By default `<Annotator>` and `<AnnotatorProvider>` make a store of their own, which only components inside them can reach and which goes when they unmount. Create the store yourself when code outside the annotator needs it, or when the state must outlive it:

- **Loading annotations that arrive later**, or applying a colleague's changes from a websocket: call the store's actions from wherever the data arrives.
- **Keeping the state across an unmount**: a tab, a route, a collapsed panel.
- **Controls outside the annotator**: a Save button in the header, an unsaved-changes badge, a review list.
- **Testing your own logic with no viewer**: see [below](#testing-with-no-viewer).

```tsx
// React

function CaseView({ savedDocument }: { savedDocument: unknown }) {
  const [store] = useState(() =>
    createAnnotatorStore({ initialAnnotations: deserialize(savedDocument).byImage }),
  );
  const [open, setOpen] = useState(true);
  const status = useSyncExternalStore(
    store.subscribe,
    store.getConstraintStatus,
    store.getConstraintStatus,
  );

  return (
    <>
      <header>
        {status.rectangle.currentCount} rectangles
        <button onClick={() => save(serialize(store.getSnapshot().annotationState))}>Save</button>
        <button onClick={() => setOpen(!open)}>Show or hide</button>
      </header>
      {open && <Annotator store={store} images={images} contexts={contexts} />}
    </>
  );
}
```

```tsx
// Solid

function CaseView(props: { savedDocument: unknown }) {
  const store = createAnnotatorStore({
    initialAnnotations: deserialize(props.savedDocument).byImage,
  });
  const [open, setOpen] = createSignal(true);

  return (
    <>
      <header>
        {store.constraintStatus().rectangle.currentCount} rectangles
        <button onClick={() => save(serialize(store.annotationState))}>Save</button>
        <button onClick={() => setOpen(!open())}>Show or hide</button>
      </header>
      <Show when={open()}>
        <Annotator store={store} images={images} contexts={contexts} />
      </Show>
    </>
  );
}
```

The two stores read differently, each in the way of its framework, and are written alike:

|                   | React                                                         | Solid                                        |
| ----------------- | ------------------------------------------------------------- | -------------------------------------------- |
| State             | `getSnapshot()`                                               | `annotationState`, `uiState`, `contextState` |
| Constraint status | `getConstraintStatus()`                                       | `constraintStatus()`                         |
| Following it      | `subscribe(listener)`, or `useSyncExternalStore` to render it | reading it in a component or an effect       |
| Writing           | `actions`, the same object as `useAnnotator().actions`        | the same                                     |

The constraint status describes the active context on the image in the active cell. Before an annotator has mounted, or without one, set those yourself with `actions.setContexts`, `actions.setActiveContext` and `actions.assignImageToCell`; until then every tool is disabled.

### Where to create it

- **Create one store per mount**: in a `useState` initializer in React, in a component's body in Solid. Not in React's render itself, and not inline in the prop (`store={createAnnotatorStore()}`), which makes another store each time it is read. The annotator keeps the first it was given and warns.
- **On a server, create one per request.** A store at the top level of a module is shared by every request that server handles, and would show one user's annotations to another.
- **To switch to another store, mount another annotator**: change its `key` in React, or use a keyed `<Show>` in Solid. A changed `store` prop is ignored, with a warning. One store per document keeps two documents from ever mixing.
- **Do not mount two annotators on one store at the same time.** It does not work, and you get a warning. Both act on every keyboard shortcut, so one press rotates by 180° or flips the image and flips it back, and each edit counts twice. They share one selection, grid and tool. The second one's `contexts` replace the first's, and stay after it unmounts. Give each its own store.
- **Pass `initialAnnotations` and `getInitialCellTransform` to `createAnnotatorStore`**, not to the annotator, which ignores them beside `store`, with a warning. TypeScript does not refuse the combination on the component itself. For that check in a wrapper of your own, give it the props `AnnotatorWithStoreProps` or `AnnotatorProviderWithStoreProps`.
- **With hot module replacement in development**, a store created in the module you edit is made anew on each edit, and its annotations go. If you keep a store at module level in a browser-only app, put it in a module of its own.

Only `createAnnotatorStore` can make a store. A copy of one (`{ ...store }`), an object of your own, or a store of the other binding throws a `TypeError`.

### What a remount keeps

Everything in the store: annotations, the selection, the grid and the images in it, each cell's rotation, flip, exposure and contrast, the active tool, and the brush's settings. How far each viewer was zoomed and panned is not part of the state, and starts over.

- **The active context** stays if the new `contexts` has one with its id, even if the objects are new. Otherwise the first context becomes active, or none if there are none.
- **The displayed contexts** stay until you pass `displayedContextIds`. From then on they follow the prop.
- **The selection** stays, and with the select tool on it is marked on the new canvas, also if your code made it while no annotator was mounted; <kbd>Delete</kbd> removes the annotation that is marked. With another tool on, it works as it does without an unmount: nothing marks the selected annotation until the user chooses the select tool, yet <kbd>Delete</kbd> removes it, and the next brush stroke goes on with the selected mask, which stands out by the other masks being dimmed (or by `maskStyle.selectedFill`), so not if it is the only one. If your code deleted the selected annotation in the meantime, `selectedAnnotationId` still names it; it marks nothing, and an annotation added under that id is selected. To mount with nothing selected, call `actions.setSelectedAnnotation(null)` first.
- **A selection of several annotations** does not stay: the state holds one selected id, and while several are selected it holds none. After a remount nothing is selected, and <kbd>Delete</kbd> removes nothing.
- **Whatever the user is in the middle of** as the annotator unmounts is discarded, not saved: a brush stroke, a half-drawn shape, or a shape being moved, resized or rotated with the button still down. An edit released just before counts. This holds without a store of your own too, for state you kept hold of from `useAnnotator()`.

### What is called, and when

`onAnnotationsChange` and `onConstraintChange` belong to the mounted annotator. They are called for writes made while it is mounted, wherever those come from. A write made while it is unmounted, or as it unmounts, reaches the store and whoever follows it, and is not repeated to the callbacks at the next mount. (A React `<Activity>` hides an annotator without unmounting it, so a write made meanwhile is reported when it is shown again. With two such tabs on one store, each reports what was written in the other, and a host that saves in the callback saves twice.) `onConstraintChange` is still called once after every mount, with the status at that point.

So with a store of your own, save from the store. In React, `subscribe` calls back after every write, including those to the view and those the annotator makes as it mounts. `annotationState.changeCounter` tells you whether annotations were among them:

```ts
let saved = store.getSnapshot().annotationState.changeCounter;
const stop = store.subscribe(() => {
  const { annotationState } = store.getSnapshot();
  if (annotationState.changeCounter === saved) return;
  saved = annotationState.changeCounter;
  saveSoon(serialize(annotationState)); // debounced
});
```

Solid needs no `subscribe`: an effect follows whatever it reads. `store.constraintStatus()` is computed each time it is read, and an effect or component that reads it follows every annotation. With 300 annotations a read takes about 0.05 ms in plain code and 0.3 to 0.7 ms in an effect; with 5,000, about 1 ms and 8 to 16 ms. If you read it in more than one place outside the annotator, or have many annotations, share one `createMemo(store.constraintStatus)`, which also spares its readers the writes that leave the status as it was. Outside any component, give the effect a root of its own, and call the function it returns to stop:

```ts

const stop = createRoot((dispose) => {
  let saved = untrack(() => store.annotationState.changeCounter);
  createEffect(() => {
    const { changeCounter } = store.annotationState;
    if (changeCounter === saved) return;
    saved = changeCounter;
    // Untracked, so that the effect follows the counter and nothing else.
    saveSoon(untrack(() => serialize(store.annotationState))); // debounced
  });
  return dispose;
});
```

The store copies what you give it, as [`loadAnnotations`](/osdlabel/guides/serialization/#what-you-load-stays-yours) does everywhere, so two stores can start from one document. In Solid, an effect that calls `store.actions.loadAnnotations` must do nothing else that can make it run again, or it [drops the user's edits](/osdlabel/guides/serialization/#if-your-document-is-in-a-solid-store); contexts from a Solid store of yours, set with `store.actions.setContexts`, are [followed](/osdlabel/guides/annotation-contexts/#changing-contexts-later).

When you apply changes that came from your server with the same store, set your own flag around the write if you must not save them back.

### Testing with no viewer

From each binding's `/state` entry point, `createAnnotatorStore` needs no DOM, so a test of your save or "can submit" logic runs in plain Node:

```ts

test('a case can be submitted once it has a rectangle', () => {
  const store = createAnnotatorStore();
  store.actions.setContexts(contexts);
  store.actions.setActiveContext(contexts[0].id);
  store.actions.assignImageToCell(0, imageId);
  assert.equal(canSubmit(store), false);

  store.actions.addAnnotation(savedRectangle);
  assert.equal(canSubmit(store), true);
});
```

With Solid, Node resolves `solid-js` to its server build. The store and its `constraintStatus()` are right there too, but no effect runs. To test code that follows the store in an effect, run `node --conditions=browser`, which gets the build a browser uses. See [Without a DOM](/osdlabel/guides/packages-and-architecture/#without-a-dom-tests-and-servers).

## `useConstraints`

A convenience hook for checking tool availability based on the active context's constraints.

```ts

function MyToolbar() {
  const { isToolEnabled } = useConstraints();

  return (
    <div>
      <button disabled={!isToolEnabled('rectangle')}>Rectangle</button>
      <button disabled={!isToolEnabled('circle')}>Circle</button>
    </div>
  );
}
```

## `useFullscreen`

Tracks and controls the browser's fullscreen state. Independent of `AnnotatorProvider`, so you can build your own control without adopting the rest of the annotator's state.

```tsx

function MyFullscreenButton() {
  const fullscreen = useFullscreen();
  const { fullscreenTargetRef } = useAnnotator();

  return (
    <button
      onClick={() => {
        const root = fullscreenTargetRef.element;
        if (root) void fullscreen.toggle(root);
      }}
    >
      {fullscreen.isFullscreen() ? 'Exit fullscreen' : 'Fullscreen'}
    </button>
  );
}
```

Returns `fullscreenElement`, `isFullscreen`, `isSupported` and `toggle` (Solid returns the first three as accessors; React returns plain values).

The hook itself takes no target — pass whichever element you want displayed. `fullscreenTargetRef.element` is whatever `<Annotator>` or your own layout registered; outside a provider, use any element you hold a reference to.

The browser is the source of truth here — `Escape`, F11 and the browser's own exit affordance all change fullscreen state without going through an action — so this reads `document` and stays in sync via `fullscreenchange` rather than mirroring into `UIState`.

`toggle` must be called from within a user gesture, or the browser will reject the request. It resolves `false` when refused rather than throwing. See [Fullscreen](/osdlabel/guides/basic-controls/#fullscreen) for the built-in toggle and how the target element is chosen.

## `useKeyboard`

Sets up keyboard shortcut handling. This is called automatically by `AnnotatorProvider`, so you usually don't need to call it directly unless you are building a completely custom provider setup.

```ts

```

In SolidJS, its first argument can be the shortcut map or a getter for it, such as a signal or memo. A getter is read on every keypress, so the bindings can change without re-registering the listener; `AnnotatorProvider` passes one so that a changed `keyboardShortcuts` prop takes effect on the next keypress.

---

# Basic Controls

## Drawing tools

osdlabel provides six geometric annotation tools:

<MinimalViewerDemoWrapper />

| Tool               | Shortcut | Geometry                        | Drawing action                                                         |
| ------------------ | -------- | ------------------------------- | ---------------------------------------------------------------------- |
| **Rectangle**      | `r`      | Origin, width, height, rotation | Click and drag to define opposite corners                              |
| **Circle**         | `c`      | Center, radius                  | Click and drag from center outward                                     |
| **Line**           | `l`      | Start point, end point          | Click and drag between endpoints                                       |
| **Point**          | `p`      | Single position                 | Single click to place                                                  |
| **Path**           | `d`      | Array of points, open/closed    | Click to add vertices, double click or `Enter` to finish, `c` to close |
| **Free Hand Path** | `f`      | Array of sampled points         | Click and drag to draw; release to commit                              |

A click without a drag draws nothing with the rectangle, circle or line tool. On release, a shape smaller than 3 screen pixels ([`MIN_SHAPE_SCREEN_PX`](/osdlabel/api/reference/osdlabel/fabric-annotations/variables/min_shape_screen_px/)) is discarded rather than stored, measured as a rectangle's shorter side, a circle's diameter or a line's length. A stray click therefore leaves no invisible annotation behind, and does not count toward a context's `maxCount`. The minimum is in screen pixels, so it is the same at every zoom: to draw a shape smaller than that, zoom in. The point tool is exempt, since a click is how a point is placed.

Paths use the same 3 px minimum when they are finished, measured across the whole path rather than by a shorter side. A path or free-hand stroke whose points all lie within 3 screen pixels of one another is discarded rather than stored, however it was finished: clicks at one spot ended with a double click, `Enter` or `c`, or with a click back on the first point, or a free-hand tap or scribble that never leaves one spot. The tool is then ready to start a new path. A path that reaches 3 pixels in any direction is kept, however small its area: a path is a line through its points, so it has no shorter side to measure. As for shapes, the size is judged in the view when the path is finished.

## Drawing workflow

1. Select a drawing tool (toolbar click or keyboard shortcut)
2. The active cell switches to **annotation mode** — OSD navigation is disabled
3. Click/drag on the image to draw the annotation
4. The annotation is created in **image-space** coordinates and stored in the annotation state
5. The `onAnnotationsChange` callback fires with the updated annotation list

## Selecting and editing

Press `v` (or click the select tool) to enter selection mode:

- **Click** an annotation to select it — shows resize handles and rotation control
- **Drag** a selected annotation to move it
- **Drag handles** to resize. What each shape's handles can do keeps it a shape its geometry describes:
  - a **rectangle**'s corner handles keep its proportions, or resize it freely while **Shift** is held; its side handles move one side, with or without Shift;
  - a **circle** has corner handles only, and they always keep it a circle;
  - a **line**, **polyline** or **polygon** has the full set, and **Shift** turns a side handle into a shear, which its stored points follow;
  - a **point** has none: drag it to move it.
- **Drag rotation control** (circle above the annotation) to rotate
- **Click empty canvas** to deselect what you clicked or moved since you last chose the select tool or opened the image; **Escape** deselects anything
- **Delete** / **Backspace** deletes the selected annotation, if it belongs to the active context and a cell shows its image

To edit several annotations together, drag a box from empty canvas over them, or **Shift+click** to add or remove one at a time. A multi-selection can be moved, rotated with its rotation control, and resized from its corners only. It always keeps its proportions, even with Shift held: stretching it would skew a rotated rectangle or turn a circle into an ellipse, which their geometry cannot record. Resizing it moves the point annotations in it apart or together, but each one's dot keeps its size: a point is a position, and its dot is always drawn at its style's radius. The edit saves every annotation in the selection as one change, and the selection stays selected. Only the select tool selects by drag-box, so dragging a drawing tool across existing annotations selects none of them.

## Pan and zoom in annotation mode

While drawing or selecting, you can still navigate:

- **Ctrl/Cmd + drag** — Pan the image
- **Ctrl/Cmd + scroll** — Zoom in/out

These modifier-based gestures pass through to OpenSeaDragon while keeping Fabric in control of regular mouse events.

## Fullscreen

The view controls include a fullscreen toggle that puts the annotator into the browser's native fullscreen mode. Hide it with `showFullscreenControl={false}`, on either `<Annotator>` or `<ViewControls>`. It hides itself where the browser has no element-level Fullscreen API — iPhone Safari, or an `<iframe>` without `allow="fullscreen"`.

### What goes fullscreen

By default, the whole `<Annotator>` — toolbar, filmstrip, grid and status bar together. It claims its own root through `fullscreenTargetRef` on the annotator context.

If you compose those pieces yourself instead of rendering `<Annotator>`, claim your own root the same way:

```tsx
const { fullscreenTargetRef } = useAnnotator();

// Solid
<div ref={(el) => (fullscreenTargetRef.element = el)}>
  <Toolbar />
  <ViewControls />
  <GridView columns={2} rows={1} images={images} />
</div>;
```

In React, wrap the assignment in a `useCallback` so the ref is not detached and reattached on every render:

```tsx
const { fullscreenTargetRef } = useAnnotator();
const setRoot = useCallback(
  (el: HTMLDivElement | null) => {
    fullscreenTargetRef.element = el;
  },
  [fullscreenTargetRef],
);

<div ref={setRoot}>{/* … */}</div>;
```

Or name an element explicitly, which takes precedence over both:

```tsx
<Annotator
  fullscreenTarget={() => document.getElementById('workspace')}
  images={images}
  contexts={contexts}
/>
```

Nothing claimed and no prop set? The toggle falls back to the document element, so it is never inert.

Whatever you target **must contain the annotator's own UI**. Anything rendered outside the fullscreen element is invisible while fullscreen — including the button that exits it, and including tooltips or menus your app portals to `document.body`. Escape and the browser's own affordance still work, and `useFullscreen` still reports the state, so you can render your own exit control if you deliberately target something else.

### Escape does one thing at a time

The browser exits fullscreen on `Escape` and that keypress cannot be intercepted. So while fullscreen, the annotator ignores `Escape` entirely — it will not deselect, clear the active tool, or cancel an in-progress polyline. One press, one effect; press it again once you are out to cancel as usual. Every other shortcut keeps working.

This applies to the Fullscreen API only. Browser-native fullscreen (F11, kiosk mode) is not exited by `Escape` either, so there is nothing to disambiguate and shortcuts behave normally.

### What happens to the view

Entering or leaving fullscreen preserves the centre of the image and scales it by the change in the container's diagonal, so the round trip returns you to the exact zoom and centre you started from. The image is not re-fitted, and annotations stay locked to it throughout.

### Tracking the state yourself

`useFullscreen` is independent of `AnnotatorProvider`, so you can build your own control:

```tsx
const fullscreen = useFullscreen();
const { fullscreenTargetRef } = useAnnotator();

// Solid: accessors. React: plain values.
<button
  onClick={() => {
    const root = fullscreenTargetRef.element;
    if (root) void fullscreen.toggle(root);
  }}
>
  {fullscreen.isFullscreen() ? 'Exit' : 'Fullscreen'}
</button>;
```

`toggle` must be called from within a user gesture — browsers reject a fullscreen request otherwise. It resolves `false` rather than throwing when refused.

### Styling

The `<Annotator>` root paints a dark background so the black fullscreen backdrop does not show through. Override it via `style` if your app is light-themed:

```tsx
<Annotator style={{ background: '#fff' }} images={images} contexts={contexts} />
```

## Polyline tool workflow

The polyline tool is multi-click (not drag-based):

1. Press `d` to activate the polyline tool
2. Click to place each vertex — a preview line follows the cursor
3. Double click, or press `Enter`, to finish as an open polyline
4. Press `c`, or click the first vertex, to close as a polygon
5. Press `Escape` to cancel the polyline in progress

The double click places its own final vertex where you click, so you do not
need a separate click before it.

Polylines require at least 2 points to be committed; polygons require at least 3.

## Free hand path tool workflow

The free hand path tool captures a continuous stroke as you drag:

1. Press `f` to activate the free hand path tool
2. Click and hold, then drag to draw — vertices are sampled automatically as you move
3. **Release** the mouse button to commit the annotation
4. By default the stroke is **closed** (a filled polygon); hold **Shift** while drawing to produce an **open** polyline instead
5. Press `Escape` during a drag to cancel

Closed polygons require at least 3 sampled points; open polylines require at least 2. If the stroke is too short the annotation is discarded automatically.

## Programmatically selecting a tool

Activate a tool through the toolbar UI or keyboard shortcuts. Tools are only available if enabled by the active [annotation context](/osdlabel/guides/annotation-contexts/).

```tsx
const { actions } = useAnnotator();

// Programmatically set the active tool
actions.setActiveTool('rectangle');

// Switch to selection mode
actions.setActiveTool('select');

// Deactivate all tools (navigation mode)
actions.setActiveTool(null);
```

---

# Viewer Grid

## Grid view

The `GridView` component displays images in an MxN grid. Each cell is an independent OpenSeaDragon viewer with its own Fabric.js overlay.

```tsx

<GridView
  columns={uiState.gridColumns}
  rows={uiState.gridRows}
  maxColumns={4}
  maxRows={4}
  images={images}
/>;
```

## Grid dimensions

Resize the grid using keyboard shortcuts or the `GridControls` component (which provides a visual "Table Selector" UI):

- `=` / `+` — Add a column (up to `maxColumns`)
- `-` — Remove a column (minimum 1)

```tsx

<GridControls maxColumns={4} maxRows={4} />;
```

#### Programmatic control:

```tsx
const { actions } = useAnnotator();
actions.setGridDimensions(2, 2); // 2x2 grid
```

## Active cell

Only one cell can be in annotation mode at a time. Click a cell to activate it, or use number keys `1`-`9` to select cells by position.

```tsx
const { actions, uiState } = useAnnotator();

// Get the active cell index
const activeCell = uiState.activeCellIndex;

// Set the active cell programmatically
actions.setActiveCell(0);
```

The active cell is highlighted visually and receives all drawing/selection input. Other cells display annotations in read-only mode (navigation only).

The index is always clamped into the grid that currently exists, so **size the grid before restoring a saved active cell**:

```tsx
// Right: the grid can hold cell 3 by the time it is selected
actions.setGridDimensions(2, 2);
actions.setActiveCell(3);

// Wrong: on a 1x1 grid this selects cell 0, and growing the grid later
// does not recover the 3
actions.setActiveCell(3);
actions.setGridDimensions(2, 2);
```

The index is also normalised to a whole, finite cell: `setActiveCell(1.5)` selects cell 1, and a `NaN` index selects cell 0. `setGridDimensions` does the same for its dimensions, so no input leaves the active cell addressing something the grid cannot render.

Cell-selection key presses behave differently on purpose: `4` on a 1x1 grid does nothing rather than selecting cell 0, because silently moving the selection somewhere the user did not press is worse than ignoring the key.

**Shrinking the grid moves the active cell and does not move it back.** If cell 3 is active on a 2x2 and the grid shrinks to 1x1, the active cell becomes 0 — and growing back to 2x2 leaves it at 0. This is worth knowing because the _assignments_ of pruned cells behave the opposite way: they are kept, so a shrink/expand round trip restores the images those cells were showing while the selection stays where the shrink put it. Reaching for `-` then `=` therefore costs the user their cell selection but not their layout.

## The selection

There is one selected annotation, `uiState.selectedAnnotationId`. While the select tool is on, the active cell marks that annotation on the canvas, whether the user clicked it, painted it with the brush, or your code selected it with `actions.setSelectedAnnotation`.

Changing the grid keeps the selection: showing another image in its cell, swapping two cells, maximising one, or resizing the grid. So does anything that redraws the annotations, such as moving one or an update your code makes. It ends when the user selects another annotation or presses `Escape`, when your code sets it, or when the annotation is deleted. A press on empty canvas with the select tool ends it too, if the user made the selection, or clicked or moved the annotation, since the select tool was last chosen and the image was last shown in the active cell. Any other selection is left, such as one made by your code or by the brush, so a stray press does not keep the brush from going on with its mask. The user can click the annotation again, or press `Escape`.

- While no cell shows its image, `Delete` and `Backspace` do nothing to it, as you cannot see what they would delete. It is marked again once the active cell shows its image.
- An annotation of a context that is not the active one can be selected too, by your code, to raise its labels for example. It has no mark on the canvas, and `Delete` leaves it alone.
- Several annotations selected together, with a drag-box or `Shift`+click, are held by the canvas alone: `selectedAnnotationId` is `null` then. Selecting one annotation from your code ends it, and if all but one are deleted, that one becomes the selected annotation. `setSelectedAnnotation(null)` does not, since it changes nothing.
- If your code deletes the selected annotation while another tool is on or its cell shows another image, `selectedAnnotationId` is cleared once the select tool is chosen or the image is shown again.
- Select with `setSelectedAnnotation`, not on the Fabric canvas: osdlabel cannot tell your `discardActiveObject()` from the user deselecting. A Fabric object of your own, without an `id`, can be active beside the selected annotation, and `Delete` deletes the annotation then.

## Filmstrip

The `Filmstrip` component shows thumbnails of all available images and allows drag-to-assign interaction:

```tsx

<Filmstrip images={images} position="left" />;
```

The `position` prop accepts `'left'`, `'right'`, or `'bottom'`.

Click an image in the filmstrip to assign it to the currently active grid cell. A thumbnail click only ever assigns, so clicking the image the active cell already shows changes nothing, and the cell keeps its rotation, flip, negative, exposure and contrast. Assigning a different image starts it from a fresh view.

Thumbnails are buttons, so the filmstrip works from the keyboard too: `Tab` to a thumbnail and press `Enter` or `Space` to assign it. Each one is named with its image and its state for assistive tech (for example "Landscape, shown in the active cell"), and the active cell's image is marked `aria-current`. The filmstrip itself is a list labelled "Images" (`FILMSTRIP_LABEL`), so assistive tech announces it and how many images it holds.

To empty a cell, use the `✕` badge on the thumbnail the active cell is showing. It is a real button: focusable, labelled for assistive tech, and the only control that clears. The badge is drawn at 16px, but the button around it is a 24px target. Clearing it from the keyboard moves focus to the same image's thumbnail, so `Enter` there puts the image straight back. Keeping it separate from the thumbnail matters because clearing also drops the cell's view transform with no undo — if a thumbnail click cleared, an ordinary double-click would assign and then immediately wipe the cell.

The border tells you how the image relates to the active cell:

| Border                        | Meaning                      | Clicking the thumbnail          |
| ----------------------------- | ---------------------------- | ------------------------------- |
| Bright blue, with a `✕` badge | Shown in the **active** cell | Re-assigns it (no change)       |
| Muted blue                    | Shown in **another** cell    | Assigns it into the active cell |
| Grey                          | Not shown anywhere           | Assigns it into the active cell |

## Assigning images to cells

```tsx
const { actions } = useAnnotator();

// Assign an image to cell 0
actions.assignImageToCell(0, createImageId('my-image'));

// Clear cell 0, returning it to the empty placeholder
actions.unassignImageFromCell(0);
```

Each cell can display one image at a time. Multiple cells can show the same image, but annotations are shared (stored by image ID, not by cell).

Clearing a cell affects only that cell's assignment and view transform — rotation, flip, negative, exposure and contrast are reset, and there is no undo. Annotations are stored by image ID, so they survive a clear and reappear if the image is assigned again.

## Setting a cell's view transform

Each cell has its own view transform (`uiState.cellTransforms[cellIndex]`): rotation, horizontal and vertical flip, negative, exposure and contrast. The view controls change it one step at a time; a host can also set it absolutely, in one store write:

```tsx
const { actions } = useAnnotator();

// Any subset of the six fields; the rest keep their value.
actions.setCellTransform(0, { rotation: 270, flippedH: true });
// The same, for the active cell.
actions.setActiveImageTransform({ exposure: 0.2 });
```

Rotation snaps to the nearest multiple of 90, a tie rounding up (`45` gives `90`, `-45` gives `0`), and wraps into [0, 360), so `-90` stores `270`. Exposure and contrast are clamped to [-1, 1]. A non-finite number is ignored. Flip flags are stored exactly as given, although some combinations look alike: both flips at 0° renders like 180°, and a vertical flip at 0° like a horizontal flip at 180°. Annotations are unaffected either way, since they are stored in image space.

### A stored orientation per image

A host that keeps each image's orientation as data passes `getInitialCellTransform` to `<Annotator>` (or `AnnotatorProvider`). Keep that data reactive, so the view controls notice when it changes. In Solid, read a signal or store inside the function:

```tsx
const [orientation, setOrientation] = createStore<Record<ImageId, Partial<CellTransform>>>({});

<Annotator
  images={images}
  contexts={contexts}
  getInitialCellTransform={(imageId) => orientation[imageId]}
/>;
```

In React, hold it in state, so a change re-renders the provider:

```tsx
const [orientation, setOrientation] = useState<Record<ImageId, Partial<CellTransform>>>({});

<Annotator
  images={images}
  contexts={contexts}
  getInitialCellTransform={(imageId) => orientation[imageId]}
/>;
```

Whenever a cell is given a different image — from the filmstrip or through `actions.assignImageToCell` — it starts at the returned transform, merged over the default and normalized as above, in the same write as the assignment, so the image never shows a frame at the default orientation. Return `undefined` for the default. The view controls' reset button and the reset shortcut (`actions.resetActiveImageView()`) then return the cell to that transform instead of the default. Without the prop, every image starts at, and resets to, the default.

The reset button is shown only while the cell differs from that transform (the same value is available as `useAnnotator().activeInitialCellTransform`, resolved by `osdlabel`'s `resolveInitialCellTransform`). It compares field by field, not by how the image looks: `{ flippedV: true }` and `{ flippedH: true, rotation: 180 }` render alike but differ, so a cell at one with the other stored still offers a reset.

The actions call the function afresh each time, so they always use the current data. The reset button's visibility is only as fresh as the data is reactive: in Solid it follows a signal or store the function reads, and in React a change that re-renders the provider. Data in a plain `Map` or object is picked up only on the next change to the active cell's transform or image, so until then the button can show (or hide) wrongly. The function must be pure and cheap, since it runs on every such check, and must not throw.

A host that persists the user's turns writes them back to the same data, for example from an effect over `uiState.cellTransforms`. The stored orientation then matches the cell, so the reset no longer turns the image back; it only undoes negative, exposure and contrast (unless you store those too), and the button hides when they are at their stored values.

A grid shrink keeps the images of the cells it removes, so an expand shows them again, but drops their view transforms. A cell restored that way starts at `getInitialCellTransform` for its image, as a fresh assignment would, in the same write as the resize.

## Using the all-in-one Annotator

The `Annotator` component bundles the grid, filmstrip, toolbar, and status bar into a single layout:

<MinimalViewerDemoWrapper />

```tsx

<Annotator
  images={images}
  contexts={contexts}
  filmstripPosition="left"
  maxGridSize={{ columns: 4, rows: 4 }}
  showGridControls
  showFilmstrip
  showViewControls
  showFps
/>;
```

- Set `showFilmstrip={false}` to hide the filmstrip sidebar.
- Set `showGridControls={true}` to show the grid dimension selector in the toolbar.
- Set `showStatusBar={false}` to hide the status bar; the viewer takes its height. Keyboard shortcuts and context cycling work as before. The FPS counter lives in the status bar, so `showFps` has no effect while it is hidden.
- Set `contextLabel` to rename "Context" in the status bar and the context switcher, if your own domain uses the word for something else: `contextLabel="Task"` shows `Task: …` and `Task:`. `noContextLabel` replaces the status bar's "No context" shown when no context is active.

---

# Annotation Contexts

## What is a context?

An annotation context defines a scope where annotations exist — for example, multiple annotation and labelling tasks. Each context specifies which drawing tools are available and optionally limits how many annotations of each type can be created.

Annotation contexts are an extension of the core Annotation model, and are defined in the `@osdlabel/annotation-context` package.

Only one context is active at a time.

<MultipleContextsDemoWrapper />

## Defining contexts

```tsx

const contexts: AnnotationContext[] = [
  {
    id: createAnnotationContextId('buildings'),
    label: 'Buildings',
    // Only annotate buildings in specific regions
    imageIds: [createImageId('sample-1'), createImageId('sample-2')],
    tools: [
      // Up to 10 building outlines per image
      { type: 'rectangle', maxCount: 10, countScope: 'per-image' },
      // Up to 5 freehand boundaries total for irregular shapes
      { type: 'polyline', maxCount: 5 },
    ],
  },
  {
    id: createAnnotationContextId('roads'),
    label: 'Roads',
    tools: [
      // Trace road segments with lines
      { type: 'line', maxCount: 20, countScope: 'per-image' },
      // Mark intersections
      { type: 'point', maxCount: 15 },
    ],
  },
  {
    id: createAnnotationContextId('landmarks'),
    label: 'Landmarks',
    tools: [
      { type: 'rectangle' },
      { type: 'circle' },
      { type: 'line' },
      { type: 'point' },
      { type: 'polyline' },
      { type: 'freeHandPath' },
    ],
  },
];
```

## Tool constraints

Each tool in a context can have:

| Property       | Type                       | Default       | Description                                                                                                       |
| -------------- | -------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------- |
| `type`         | `ToolType`                 | (required)    | `'rectangle'` \| `'circle'` \| `'line'` \| `'point'` \| `'polyline'` \| `'freeHandPath'` \| `'segmentationBrush'` |
| `maxCount`     | `number`                   | unlimited     | Maximum number of annotations of this type                                                                        |
| `countScope`   | `CountScope`               | `'global'`    | Whether `maxCount` applies per-image or globally across all images                                                |
| `defaultStyle` | `Partial<AnnotationStyle>` | default style | Override the default stroke/fill for this tool                                                                    |
| `brush`        | `BrushContextOptions`      | none          | For `segmentationBrush`: `maxDownsample`, how coarse a stroke may make its mask to fit the cap                    |

When a tool's `maxCount` is reached, it is automatically disabled in the toolbar and via keyboard shortcuts.

For `segmentationBrush`, `maxCount` limits how many **mask annotations** the
context may hold, not how many strokes you may paint: a stroke that refines the
selected mask never creates an annotation, so it does not count against the
limit.

Note the interaction with auto-deactivation, though. Painting the last allowed
mask disables the brush and switches to the select tool, and a disabled tool
cannot be reselected — so at the limit, refining becomes unreachable through
the UI even though the tool itself would permit it. If your workflow is "paint
`n` masks, then refine them", leave `maxCount` unset (or set it above `n`) and
enforce the count at review time. Tracked in
[#154](https://github.com/osdlabel/osdlabel/issues/154); see also the
[Segmentation Brush
guide](/osdlabel/guides/segmentation-brush/#painting-into-an-existing-mask).

`brush.maxDownsample` lets a stroke coarsen its mask instead of being refused
at the cell cap: a power of two up to 2^16, default 1 (refuse). The strategy
and the `onCoarsen` callback are the provider's (`brushOptions`), so a context
stays plain data. See [Coarsening a mask that outgrows the
cap](/osdlabel/guides/segmentation-brush/#coarsening-a-mask-that-outgrows-the-cap).

### Styling a tool

`defaultStyle` merges over `DEFAULT_ANNOTATION_STYLE` and applies to every annotation the tool
creates — and to the **in-progress preview** as well, so a shape is drawn in the colour it will be
committed in. Every tool honours it, including `polyline` and `freeHandPath`:

```tsx
{
  type: 'polyline',
  defaultStyle: { strokeColor: '#00e5ff', strokeWidth: 3 },
}
```

| Field             | Type                | Description                                                      |
| ----------------- | ------------------- | ---------------------------------------------------------------- |
| `strokeColor`     | `string`            | Stroke colour                                                    |
| `strokeWidth`     | `number`            | Stroke width                                                     |
| `strokeDashArray` | `readonly number[]` | Dash pattern; also used for the preview when set                 |
| `fillColor`       | `string`            | Fill colour                                                      |
| `fillOpacity`     | `number`            | Fill alpha (0–1)                                                 |
| `opacity`         | `number`            | Object opacity (0–1)                                             |
| `pointRadius`     | `number`            | Radius of `point` annotations, in image pixels (defaults to `5`) |

The preview is drawn unfilled and dashed so it stays distinguishable from committed annotations. If
the style sets its own `strokeDashArray`, the preview uses that instead.

While a `polyline` is being drawn, a marker is rendered at each clicked vertex. The first vertex is
drawn larger as a hollow ring — it is the close target — and fills in solid once the pointer is close
enough that clicking would close the path into a polygon. Pass marker options to the tool to change
the radii and colours, or `{ enabled: false }` to turn them off:

```tsx
<Annotator vertexMarkers={{ radius: 4, firstRadius: 7, color: '#00e5ff' }} ... />
```

The same options reach a directly-constructed tool as its second argument:

```tsx
new PolylineTool(undefined, { radius: 4, firstRadius: 7, color: '#00e5ff' });
```

Changing `vertexMarkers` to a different value rebuilds the active tool and discards an
in-progress path, so drive it from constants or settled state rather than a value that
animates while the user is drawing.

## Count scope

The `countScope` property controls how annotations are counted against `maxCount`:

- **`'global'`** (default) — Counts all annotations of this type across all images
- **`'per-image'`** — Counts annotations per image independently

```tsx
{
  type: 'line',
  maxCount: 3,
  countScope: 'per-image', // Each image can have up to 3 lines
}
```

## Image scoping

A context can be restricted to specific images using the `imageIds` property:

```tsx
{
  id: createAnnotationContextId('context1'),
  label: 'My context',
  imageIds: [createImageId('img-1'), createImageId('img-2')],
  tools: [{ type: 'line', maxCount: 3 }],
}
```

When the active cell shows an image not in the context's `imageIds`, all tools are disabled. If `imageIds` is omitted, the context applies to all images.

## Setting contexts

Pass contexts to the `Annotator` component or set them programmatically:

```tsx
// Via Annotator component
<Annotator images={images} contexts={contexts} />;

// Via actions (when using AnnotatorProvider)
const { actions } = useAnnotator();
actions.setContexts(contexts);
actions.setActiveContext(contexts[0].id);
```

### Changing contexts later

`<Annotator>` reads `contexts` once, when it mounts, and does not follow a new value of the prop. It does follow `displayedContextIds`. To change the contexts, call `actions.setContexts` with the new ones, from a component given as `providerChildren` for instance. The annotator keeps a copy of what you pass, so changing your own object afterwards has no effect until you pass it again. Passing contexts equal to the current ones changes nothing.

In Solid, contexts that are in a store of yours are followed instead of copied: `setStore('contexts', 0, 'tools', 0, 'maxCount', 1)` changes the limit in the annotator at once, whether you passed them to `<Annotator>` or to `setContexts`, and an effect that passed them does not run again. What is followed is what you passed. After `actions.setContexts(store.contexts)` that includes a context added to the array; `<Annotator>` makes an array of its own, so it follows each context but not the list. Pass what you read from the store, `store.contexts`: contexts taken from `unwrap`, or the array the store was created from, may be copied like any other object. And do not load annotations in the effect that sets the contexts, or replacing the contexts [drops the user's edits](/osdlabel/guides/serialization/#if-your-document-is-in-a-solid-store).

## Switching contexts

You can switch contexts programmatically using actions:

```tsx
const { actions } = useAnnotator();
actions.setActiveContext(contextId);

// Clear the active tool when switching contexts
actions.setActiveTool(null);
```

Or enable the built-in UI in the `Annotator` component:

```tsx
<Annotator images={images} contexts={contexts} showContextSwitcher={true} />
```

The `ContextSwitcher` component can also be used independently in custom layouts. See [Components](/osdlabel/guides/components/#contextswitcher).

## Displaying multiple contexts

By default, only the active context's annotations are visible on the canvas. You can display annotations from additional contexts as a read-only overlay — visible but not selectable or editable.

### Via the Annotator component

```tsx
<Annotator
  images={images}
  contexts={contexts}
  displayedContextIds={[createAnnotationContextId('ctx1'), createAnnotationContextId('ctx2')]}
/>
```

### Via actions (when using AnnotatorProvider)

```tsx
const { actions } = useAnnotator();
actions.setDisplayedContexts([
  createAnnotationContextId('ctx1'),
  createAnnotationContextId('ctx2'),
]);
```

The active context is always displayed regardless of `displayedContextIds`. Annotations from non-active displayed contexts are rendered on the canvas but cannot be selected, moved, or modified.

## Reading constraint status

Use the `constraintStatus` accessor to check which tools are enabled:

```tsx
const { constraintStatus } = useAnnotator();

const status = constraintStatus();
// status.rectangle.enabled — boolean
// status.rectangle.currentCount — number
// status.rectangle.maxCount — number | null
```

Or use the `useConstraints` hook for convenience:

```tsx

const { isToolEnabled, canAddAnnotation } = useConstraints();

if (isToolEnabled('rectangle')) {
  // Rectangle tool is available
}
```

### From outside the annotator

`onConstraintChange` on `<Annotator>` and `<AnnotatorProvider>` hands the status to code outside the provider, such as a toolbar of your own elsewhere on the page:

```tsx
<Annotator
  images={images}
  contexts={contexts}
  onConstraintChange={(status) => myToolbar.setRectangleEnabled(status.rectangle.enabled)}
/>
```

It is called once when the annotator has mounted (in Solid, a microtask later), even if no tool is enabled yet, so you can initialise from it. After that it is called only when a tool becomes enabled or disabled, or its count or limit changes. It is not a signal that an annotation changed: use [`onAnnotationsChange`](/osdlabel/guides/serialization/#listening-to-changes) for that.

---

# Serialization

osdlabel provides built-in functions for serializing its internal state into a standard JSON document format and deserializing it back.

<SerializationDemoWrapper />

## Document format

A document is a flat JSON array of annotations, which `serialize()` writes, or the same array in a [versioned envelope](#versioned-documents), which `serializeDocument()` writes. `deserialize()` reads both. This is the array:

```json
[
  {
    "id": "ann-1",
    "imageId": "sample-1",
    "contextId": "general",
    "geometry": {
      "type": "rectangle",
      "origin": { "x": 100, "y": 200 },
      "width": 300,
      "height": 150,
      "rotation": 0
    },
    "rawAnnotationData": {
      "format": "fabric",
      "fabricVersion": "7.4.0",
      "data": { ... }
    },
    "createdAt": "2026-03-06T12:00:00.000Z",
    "updatedAt": "2026-03-06T12:00:00.000Z"
  }
]
```

### Mask annotations

Annotations painted with the [segmentation
brush](/osdlabel/guides/segmentation-brush/) carry pixels rather than a vector
shape, so they use a different `rawAnnotationData` envelope. Their `geometry` is
a **summary** — a bounding box and an exact pixel count — and the pixels
themselves live in the payload:

```json
{
  "id": "ann-2",
  "imageId": "sample-1",
  "contextId": "general",
  "toolType": "segmentationBrush",
  "geometry": {
    "type": "mask",
    "origin": { "x": 140, "y": 80 },
    "width": 230,
    "height": 200,
    "pixelCount": 33192
  },
  "rawAnnotationData": {
    "format": "osdlabel-mask",
    "data": {
      "x": 140,
      "y": 80,
      "width": 230,
      "height": 200,
      "imageWidth": 600,
      "imageHeight": 800,
      "counts": "URLNASDBASq4..."
    }
  },
  "createdAt": "2026-03-06T12:00:00.000Z",
  "updatedAt": "2026-03-06T12:00:00.000Z"
}
```

`counts` is base64 of LEB128 run lengths, row-major over the bounding box and
starting with a run of background. This is osdlabel's own encoding, not COCO —
see [Exporting masks in another format](#exporting-masks-in-another-format).

`pixelCount` is the exact number of set pixels, so it is always at most
`width * height` — validation rejects a larger one. The payload may also carry
an optional `fill` recording the mask's tint; the built-in `Annotator` does not
write one, leaving the colour to the renderer.

### Masks at a downsample

A mask may be stored coarser than the image: with `downsample: d`, each stored
**cell** stands for a `d`×`d` block of image pixels. The brush starts new
masks at `d` = 1. A stroke refines an existing mask at its own `d`, or
re-grids it finer when the view is close enough. In a context whose
`brush.maxDownsample` is above 1, a stroke that outgrows the cell cap coarsens
the mask instead of being refused. Only the run grid
changes; everything a reader uses to place the mask stays in image pixels:

```json
"geometry": {
  "type": "mask",
  "origin": { "x": 240, "y": 160 },
  "width": 120,
  "height": 80,
  "pixelCount": 9600,
  "downsample": 4
},
"rawAnnotationData": {
  "format": "osdlabel-mask",
  "data": {
    "x": 240, "y": 160, "width": 120, "height": 80,
    "imageWidth": 1280, "imageHeight": 800,
    "counts": "ANgE",
    "downsample": 4
  }
}
```

The grid conventions, which every reader and writer shares:

- **`downsample`** is a power of two from 1 to 2¹⁶. A missing field means 1,
  and 1 is never written, so a full-resolution payload is byte for byte what it
  was before the field existed. The `format` string stays `osdlabel-mask`.
- **The box and the geometry are in image (level-0) pixels** at every
  downsample. `counts` runs row-major over the box's `ceil(width / d)` ×
  `ceil(height / d)` cells.
- **The box is cell-aligned.** `x` and `y` are multiples of `d`, and so are its
  right and bottom edges (`x + width`, `y + height`), except where those are
  the image's own edges. A payload that breaks this is skipped on import.
- **Cell `(cx, cy)` covers** image pixels `[cx·d, min((cx+1)·d, W))` ×
  `[cy·d, min((cy+1)·d, H))`, where `W`×`H` is the image: cells are counted
  from the image origin, so the box's first cell is `(x / d, y / d)`. Cells in
  the last column or row of an image whose side is not a multiple of `d` are
  clipped by the image edge.
- **`pixelCount`** is the exact number of image pixels the mask covers, with
  clipped edge cells counted at their clipped size, so `area()` needs no
  knowledge of `d`.
- **Pixel-centred formats need a shift.** A cell's centre is at
  `cx·d + (d − 1) / 2` in coordinates where image pixel `i` is centred on `i`,
  so an export to OME-Zarr 0.6 (which centres pixels) carries a scale of `d`
  and a translation of `(d − 1) / 2`.

### How large a mask may be

A mask's box may hold at most 64 Mi **cells** (`MAX_MASK_CELLS`,
`ceil(width / d) · ceil(height / d)`), so a coarser mask can cover a larger
region. The bound is the format's, not one reader's: the validation schema
enforces it, `deserialize` skips a mask past it (whatever `maxMaskCells`
says — larger values are clamped), and it is checked on write too —
`encodeCanonical`, `createMaskAnnotation` and `maskAnnotationFields` throw
`MaskCapacityExceededError` rather than produce a payload every reader would
refuse.

### Versioned documents

A bare array cannot say what it is. `serializeDocument()` writes the same array inside an object that can:

```json
{
  "format": "osdlabel-annotations",
  "version": 1,
  "annotations": [ ... ]
}
```

- **`format`** is always `"osdlabel-annotations"`.
- **`version`** is a positive integer. It is raised only when a document changes in a way an older release would misread, or would lose something that matters. A release may read a newer version than the one it writes.
- **`annotations`** is exactly what `serialize()` returns for the same arguments.

`deserialize()` checks these before it looks at any annotation, and throws a `SerializationError` that says which is wrong:

```text
Validation failed: Document format is "geojson", not "osdlabel-annotations"
Validation failed: Document version is 2, but this release of osdlabel reads versions up to 1; upgrade osdlabel to read it
Validation failed: Document version must be a positive integer, got "1.0.0"
Validation failed: Document annotations must be an array, got undefined
```

To ask whether this release can read a versioned document before you load it, check it with the schema `deserialize()` uses. It reads the envelope only, not the annotations. A bare array has no envelope to check, and is always a form `deserialize()` reads:

```ts

const readable = Array.isArray(doc) || v.safeParse(AnnotationDocumentSchema, doc).success;
```

`deserialize()` ignores any other field of the envelope, so you can add your own beside these three, such as when the document was exported or by which version of your app. `deserialize()` does not return them; read them from the parsed JSON.

Ignoring a field also means losing it: an app that loads a document and saves it again writes only the fields it knows, so your own are gone unless you add them again, and an older osdlabel would drop one that a later release adds. That is why a field that must survive raises `version`, and why a field of your own should not be the only copy of anything.

One difference from a bare array concerns only a live array you pass without going through JSON: its holes are ignored in a bare array, but refuse the document inside an envelope.

### Which one should I use?

- **You already save what `serialize()` or `onAnnotationsChange` gives you.** You need not change anything. Neither has changed, and `deserialize()` will always read a bare array.
- **You are starting out, or your documents are files that travel between apps or outlive releases.** Prefer `serializeDocument()`. If a later release has to change the format, a reader too old for it says so, rather than failing on some field deep inside.

There is one incompatibility to know before you switch: **osdlabel 0.25.0 and older cannot read the envelope.** They refuse the whole document with `Invalid type: Expected Array but received Object`. Upgrade everything that reads your documents before anything writes one. A store may hold both forms, so there is nothing to migrate.

## Exporting annotations

Use `serialize()` to create a flat array of annotations from the current state:

```tsx

const { annotationState } = useAnnotator();

const doc = serialize(annotationState);
const json = JSON.stringify(doc, null, 2);

// Save to file, send to API, etc.
```

For a [versioned document](#versioned-documents), use `serializeDocument()`. It takes the same arguments:

```tsx

const json = JSON.stringify(serializeDocument(annotationState), null, 2);
```

## Importing annotations

Use `deserialize()` to check a document, a bare array or a versioned one, and load it into the store:

```tsx

const { actions } = useAnnotator();

const parsed = JSON.parse(jsonString);
const { byImage } = deserialize(parsed);
actions.loadAnnotations(byImage);
```

These `actions` come from `useAnnotator()`, inside the annotator. To load from outside it, use the `actions` of [a store you own](/osdlabel/guides/state-and-hooks/#owning-the-store).

`deserialize()` checks a document's annotations in three steps, the cheap one first:

1. Before it decodes any mask, it checks what each annotation declares against itself, with `OsdAnnotationCrossFieldSchema` from `@osdlabel/validation`: that its `geometry.type` and the kind of its `rawAnnotationData` agree ([below](#geometry-and-the-saved-fabric-object)), and that its `toolType` draws that geometry ([Choosing a `toolType`](#choosing-a-tooltype)).
2. It converts mask payloads written in another format and decodes every mask (see [Importing](/osdlabel/guides/segmentation-brush/#importing) in the Segmentation Brush guide).
3. It checks every annotation whole with `OsdAnnotationSchema` (see [Validation](#validation)).

If any annotation fails step 1 or step 3 it throws `SerializationError`, whose message names the first problem that step found, and returns nothing, so a bad document is never half loaded. A mask whose pixels cannot be decoded is the one exception: it is dropped alone and listed in the result's `skipped`. Because step 1 comes first, an annotation whose declared geometry disagrees with its payload or its `toolType` refuses the document even when its own pixels could not be decoded either, a document that is refused there costs no decode at all, and the refusal names that disagreement even when an earlier annotation is missing a field, which step 3 would have reported. Step 2 recomputes a mask's geometry from its pixels, so step 1 is the only point at which the geometry a mask declared is checked: under a mask payload it must be a mask geometry, or be omitted ([below](#geometry-and-the-saved-fabric-object)). Omitted, it counts as a mask geometry, so the annotation still needs `toolType: 'segmentationBrush'`, and under another tool it refuses the document whatever its pixels. The decode bounds `maxMaskCells` and `maxTotalMaskCells` (see [Importing](/osdlabel/guides/segmentation-brush/#importing)) are checked before step 1: an invalid one, `NaN` say, throws whatever the annotations hold.

### What you load stays yours

`loadAnnotations` and `initialAnnotations` copy what you pass, as do `addAnnotation`, `updateAnnotation`, `updateAnnotations`, `setContexts` and `setDisplayedContexts`, whether you call them inside the annotator or on [a store you own](/osdlabel/guides/state-and-hooks/#owning-the-store). The user's edits do not appear in your object, and changing it afterwards does not change the annotator: call `loadAnnotations` again for that. So **save from [`onAnnotationsChange`](#listening-to-changes) or from the annotator's state, not from the object you loaded**, which still holds the document as it was.

```tsx
const { byImage } = deserialize(await fetchDocument());
actions.loadAnnotations(byImage);
// ...the user edits...
save(serialize(annotationState)); // not `byImage`: it has none of the edits
```

Annotations the annotator gave you are recognised when you pass them back, and are not copied. To merge a change from elsewhere, load the current annotations with the one that changed replaced: only its image is redrawn, and unchanged masks are not decoded again. Loading a document equal to the current annotations redraws nothing.

```tsx
actions.loadAnnotations({
  ...annotationState.byImage,
  [imageId]: { ...annotationState.byImage[imageId], [changed.id]: changed },
});
```

Plain objects, arrays, `Map`s and `Set`s are copied. Anything else, such as a class instance, is kept as it is, and so is an object from another realm (an iframe, say), which is not recognised as plain data.

#### If your document is in a Solid store

It is copied all the same, so a later write into your store does not reach the annotator, and `createEffect(() => actions.loadAnnotations(store.doc))` does not run again for a write inside `store.doc`. Make the change with an action, which keeps everything the user has drawn since:

```tsx
// not: setStore('doc', imageId, id, 'label', 'Reviewed')
actions.updateAnnotation(id, imageId, { label: 'Reviewed' });
```

To add an annotation or replace one whole, use the merge shown above.

**Every call to `loadAnnotations` drops the edits that are not in what you pass, even if you pass the same object as before.** So an effect that loads must not run again for anything but another document. Keep it free of everything else you read, contexts above all:

```tsx
createEffect(() => {
  actions.setContexts(store.contexts);
  actions.setActiveContext(store.contexts[0].id);
});
// On its own: in the effect above, new contexts would load the document again.
createEffect(() => actions.loadAnnotations(store.doc));
```

Do not mirror the document both ways, with an effect that reads all of it and an `onAnnotationsChange` that writes into it. A load calls `onAnnotationsChange` too, so the two can call each other without end, and of two changes made in one `batch`, the user's and yours, one is lost. Keep what `onAnnotationsChange` gives you for saving, apart from what you load.

An annotation the annotator gave you is the annotator's own object. If you put it in your store and write into it there, the annotator shows that, without calling `onAnnotationsChange`.

Contexts in a Solid store are followed: see [Changing contexts later](/osdlabel/guides/annotation-contexts/#changing-contexts-later).

### Keeping your own fields

`deserialize()` returns only the fields osdlabel knows. If your app adds fields to its annotations, they are saved, since `serialize()` writes whatever is in state, but **dropped when the document is loaded, without an error**. That goes for a field at the top level of an annotation, inside its `geometry`, and inside its `rawAnnotationData`. (A saved Fabric object, `rawAnnotationData.data` on a vector annotation, is kept whole.)

To keep your top-level fields, read the document with `deserializeWithExtensions()` and declare them in its `extensionSchema`:

```ts

const ReviewFields = v.object({
  reviewer: v.string(),
  score: v.optional(v.number()),
});

const { byImage } = deserializeWithExtensions(JSON.parse(jsonString), {
  extensionSchema: ReviewFields,
});
// Each annotation is typed with `reviewer: string` and `score?: number`.
```

It reads the same documents as `deserialize()` and takes the same options besides. The schema is required, and `deserialize()` takes none, so if your code may or may not have one, let it pick the function:

```ts
const result = schema
  ? deserializeWithExtensions(doc, { extensionSchema: schema })
  : deserialize(doc);
```

Any library that implements [Standard Schema](https://standardschema.dev/) works, such as Valibot, Zod or ArkType, as long as the schema validates synchronously.

- **The schema sees only your fields**, never osdlabel's own (`id`, `geometry`, `label` and so on), and may not return one of those. The example above keeps the fields it declares and drops the rest; `v.looseObject` keeps every field, and `v.strictObject` refuses a document with one it does not declare.
- **Of your fields, what the schema returns is what is kept**, so defaults and transforms apply.
- **`metadata` is the exception.** osdlabel no longer creates this field but still reads it, so it is kept even when your schema does not return it. Your schema is given it too, so a `v.strictObject` must declare it to accept a document that has it, and it must be an object: osdlabel refuses anything else before your schema runs.
- **A field that does not match refuses the document**, as a fault in osdlabel's own fields does. If older annotations lack a field, declare it optional.
- **A field osdlabel owns never reaches your schema**, so if it requires `label`, say, that is reported missing. A later release may add a field to annotations, and your schema would then stop receiving one of the same name, so prefix your fields or keep them all under one field of your own (`acme: { reviewer, score }`).
- **`geometry` and `rawAnnotationData` are not covered.** Keep your data at the top level of the annotation.

```text
Validation failed: Annotation "a1" does not match extensionSchema at score: Invalid type: Expected number but received "high"
```

### Flat out, keyed in

The two directions are intentionally **asymmetric**, and it trips people up:

- **`serialize(state)` returns a flat `Annotation[]`** — and so does the `onAnnotationsChange` callback (see [below](#listening-to-changes)). That flat array **is** your persistable document; you can save the callback's argument directly without calling `serialize` yourself. (`serializeDocument(state)` returns the same array under `annotations`.)
- **`deserialize(doc)` returns a keyed `{ byImage }` map** — `Record<ImageId, Record<AnnotationId, Annotation>>` — which is the exact shape `loadAnnotations` expects for the store.

So: persist the **flat** array, load it back through `deserialize` to get the **keyed** map. If you keep your own annotation list (e.g. a flat `Annotation[]` from `onAnnotationsChange`), you still pass it through `deserialize` to seed the store.

### Geometry and the saved Fabric object

Every vector annotation stores its shape twice, and each copy is authoritative for something different:

| Field               | Authoritative for                                                                                              |
| ------------------- | -------------------------------------------------------------------------------------------------------------- |
| `rawAnnotationData` | What is painted on the canvas, and what the user selects, drags, resizes and rotates                           |
| `geometry`          | What is measured and labelled, what `boundingBox` and `centroid` read, and the shape hosts read from an export |

When the user draws or edits a shape, both fields are written together from the same Fabric object: an edit recomputes `geometry` from the edited object. So the two agree in everything the annotator saves, except in data saved by earlier releases: rectangles saved up to 0.21.0 ([below](#rectangles-saved-by-earlier-releases)), and rectangles and circles that releases up to 0.22.0 let the user skew or stretch ([below](#rectangles-and-circles-saved-skewed-or-stretched)).

A document edited by hand or written by another tool can pair them wrongly. `deserialize` rejects an annotation whose saved Fabric object is not the class that paints its geometry's type:

| `geometry.type`   | Fabric class in `rawAnnotationData.data.type` |
| ----------------- | --------------------------------------------- |
| `rectangle`       | `Rect`                                        |
| `circle`, `point` | `Circle`                                      |
| `line`            | `Line`                                        |
| `polyline`        | `Polyline`                                    |
| `polygon`         | `Polygon`                                     |

A mask is the exception. Its `rawAnnotationData` is an `osdlabel-mask` pixel payload, not a Fabric object ([Mask annotations](#mask-annotations)), and the pixels are authoritative for both: `deserialize` recomputes a mask's `geometry` from them. A mask geometry with a Fabric payload, or a vector geometry with a mask payload, is rejected:

```text
Validation failed: Annotation "m1" has mask geometry, but its rawAnnotationData is a "fabric" payload, not "osdlabel-mask"
```

This is checked on the fields as the document writes them, before the mask is decoded and its geometry recomputed, and every payload that is not Fabric counts as a mask payload: a mask exported through a codec ([below](#exporting-masks-in-another-format)) may not declare a vector geometry either. Under a vector geometry the message names the payload's format and the one the geometry needs, since a format that is not `"fabric"` may as well be a misspelling of it (`"Fabric"`) as a mask's:

```text
Validation failed: Annotation "a1" has rectangle geometry, but its rawAnnotationData's format is "coco-rle", not "fabric"
```

A mask payload may omit its `geometry`, since decoding supplies one, but a geometry it declares must be a geometry. One that is not, such as `null`, a string, `{ "type": "Rectangle" }`, or `{ "downsample": 4 }` (a mask geometry needs its `"type": "mask"`, whatever else it records), is refused with a message saying what it is, which quotes nothing of it but a string `type`, cut short, and how to fix it. The message calls the payload a mask payload, since that is how the rule counts it, and quotes its format, so a misspelled `"fabric"` shows there:

```text
Validation failed: Annotation "m1" has a mask payload (format "coco-rle"), but its geometry is an object whose type is "Rectangle", not a mask geometry; give it type "mask", or leave geometry out
```

Fabric saves the class name capitalised, as above; the lowercase name, which Fabric also loads, is accepted too. The error names the annotation and both types:

```text
Validation failed: Annotation "a1" has rectangle geometry, but its rawAnnotationData is a Fabric Circle, not a Rect
```

`deserialize` cannot tell whether the saved object sits where the geometry says: that needs Fabric to rebuild the object, and `deserialize` is synchronous. An annotation whose two fields describe the same kind of shape in different places loads as saved. It is painted from `rawAnnotationData`, measured from `geometry`, and its geometry moves to the painted shape the first time the user edits it.

So don't pair the two fields by hand. Build annotations with [`createAnnotationFromGeometry`](#seeding-from-external-geometry), which writes both from one geometry. If you change an annotation's geometry outside the annotator, rebuild it the same way, with its `id`, `toolType`, `label` and style, rather than editing `geometry` alone. `loadAnnotations` and `initialAnnotations` check neither field, so pass data from outside your app through `deserialize` first.

### Rectangles saved by earlier releases

Up to 0.21.0, a rectangle was painted centred on the corner its geometry records, half its size up and to the left of where it was drawn. Fabric 7 places an object by its centre unless told otherwise, and the rectangle tool never told it. Rectangles are now painted where their geometry says.

A rectangle's `origin`, `width` and `height` are its box before rotation, and `rotation` turns that box about its centre, so the centre is always `origin + (width / 2, height / 2)`. Those releases read `origin` back from the shape as the centre it was painted at, so that is what a rectangle saved by them holds. On a rectangle never edited, that point is also the top-left corner of the drag; after a move, resize or rotation it is only the centre.

A rectangle saved by an earlier release still paints where users saw it, because its saved Fabric data is what is drawn. Its geometry is loaded as saved, though, so its measurements, labels and exports sit half its size from the shape on screen. The geometry is corrected the first time the rectangle is edited, because it is read back from the shape's centre.

`deserialize` does not change it. To correct such rectangles when you load them, pass each annotation through `migrateLegacyRectangle`, which recomputes the geometry of an earlier release's rectangle from where it is painted and returns any other annotation unchanged:

```ts

const { byImage } = deserialize(JSON.parse(jsonString));
for (const annotations of Object.values(byImage)) {
  for (const annotation of Object.values(annotations)) {
    annotations[annotation.id] = migrateLegacyRectangle(annotation);
  }
}
actions.loadAnnotations(byImage);
```

It is a separate module that nothing else imports, so a bundle that does not use it does not include it. It is also importable on its own as `@osdlabel/fabric-annotations/legacy-rectangle`. It recognises an earlier release's rectangle by Fabric data with a centre origin whose `left` / `top` match the geometry's `origin`, to within the rounding Fabric applies when it saves.

### Rectangles and circles saved skewed or stretched

Up to 0.22.0, the select tool's handles could make a shape its geometry cannot describe. **Shift** with a side handle sheared a rectangle into a parallelogram, or a circle into a slanted ellipse, and a circle's side handles, or **Shift** with a corner, stretched it into an ellipse. The geometry kept the rectangle about the same centre, unsheared, or a circle of the larger radius, while the saved Fabric data kept the shape on screen. The handles no longer do either.

Such an annotation loads as saved: it still paints the sheared or stretched shape, and its geometry is what it was. The first time it is edited (moved, resized or rotated), its Fabric data is replaced with data that paints its geometry, in the same style, and the shape on screen snaps to what its measurements, labels and exports already described. Nothing changes it on load, and there is no migration helper for it.

### Points saved with a scaled or slanted dot

A point's dot is always drawn at its style's radius, the `radius` its Fabric `Circle` was saved with. A point saved with a scale or a skew on that `Circle` loads as saved, like the shapes above: it still paints the dot it saved, larger, smaller or slanted, until its next edit redraws it at that radius. Its geometry is only its position, which the saved `Circle` agrees with, so its measurements, labels and exports are unaffected.

## Exporting masks in another format

`serialize` takes an optional codec that re-encodes mask payloads on the way
out. Vector annotations pass through untouched:

```ts

const coco = serialize(annotationState, { maskCodec: cocoRleCodec });

// Reading it back needs a registry of the codecs you might encounter.
const registry = createMaskCodecRegistry(cocoRleCodec);
const { byImage } = deserialize(coco, { maskCodecs: registry });
```

Without `maskCodec`, masks keep the canonical `osdlabel-mask` encoding, which
round-trips exactly. Note that `{ maskCodec: cocoRleCodec }` produces osdlabel
annotations whose mask payloads are COCO RLE — it does **not** produce a COCO
dataset document. Writing your own codec, the `pycocotools` interop caveat for
very large images, and what survives a round trip are all covered in the
[Segmentation Brush guide](/osdlabel/guides/segmentation-brush/#exporting).

## Seeding from external geometry

Loading already-serialized osdlabel documents is just `deserialize` (above). The harder case is **importing annotations from another system** — you have raw geometry (a bounding box from a detector, a contour from a segmentation model, points from a CSV) but no Fabric `rawAnnotationData` envelope.

Use `createAnnotationFromGeometry` — it builds the complete annotation (geometry **and** the Fabric envelope) in one call:

```tsx

const annotation = createAnnotationFromGeometry(
  { type: 'rectangle', origin: { x: 120, y: 80 }, width: 200, height: 140, rotation: 0 },
  { imageId, contextId, toolType: 'rectangle', label: 'lesion' },
);

actions.addAnnotation(annotation);
```

It accepts any `VectorGeometry` (`rectangle`, `circle`, `line`, `point`, `polyline`, `polygon`), defaults the style to `DEFAULT_ANNOTATION_STYLE`, generates an `id` when you don't supply one, and guarantees the `id` survives serialization — so, given a `toolType` that draws the geometry ([below](#choosing-a-tooltype)), the result round-trips through `serialize` / `deserialize` like a hand-drawn annotation. To seed many at once, map over your source data and call `loadAnnotations` (or `addAnnotation` per item).

### Choosing a `toolType`

`toolType` records which tool drew the annotation, and constraints count annotations by it: a context's limit on rectangles counts the annotations whose `toolType` is `'rectangle'`. Pass a tool that draws your geometry's type. For most shapes that is the tool of the same name. A path has two, because the polyline and freehand tools each draw an open path or close one:

| `toolType`          | Resulting `geometry.type`                         |
| ------------------- | ------------------------------------------------- |
| `rectangle`         | `rectangle`                                       |
| `circle`            | `circle`                                          |
| `line`              | `line`                                            |
| `point`             | `point`                                           |
| `polyline`          | `polyline` (open path) or `polygon` (closed path) |
| `freeHandPath`      | `polygon` (closed path) or `polyline` (open path) |
| `segmentationBrush` | `mask` ([Seeding a mask](#seeding-a-mask))        |

`deserialize` rejects any other pairing. Loaded, an annotation recorded under another tool would count against that tool's limit and free a place in its own: a rectangle recorded as `'line'` would use up one of the context's lines. The error names the annotation, its geometry type, its `toolType` and the tool types that draw it:

```text
Validation failed: Annotation "a1" has rectangle geometry, but its toolType is "line", not "rectangle"
```

A mask payload that omits its `geometry` is checked as mask geometry, since decoding gives it one, so it too needs `'segmentationBrush'`. Its message says what the annotation declares, the payload with its format and no geometry, so a misspelled `"fabric"` shows there too:

```text
Validation failed: Annotation "m1" has a mask payload (format "coco-rle") and no geometry, but its toolType is "rectangle", not "segmentationBrush"
```

`createAnnotationFromGeometry` does not check the pairing, so an annotation built with another one is stored and counted as given, and its document is then refused when it is loaded.

The static `toolTypeToGeometryType` helper returns one type per tool, `polyline` for both `'polyline'` and `'freeHandPath'`, but at runtime the polyline tool draws a closed `polygon` when the path is closed, and the freehand **tool** draws a closed `polygon` by default (an open `polyline` only when Shift is held). When importing a freehand contour, set `geometry.type` to whichever matches your data and pass `toolType: 'freeHandPath'`.

Multi-point shapes import the same way: pass `{ type: 'polyline', points }` (open) or `{ type: 'polygon', points }` (closed), where `points` is an array of image-space `{ x, y }` coordinates. Annotations drawn with the built-in freehand tool are already plain `polygon` / `polyline` geometry, so there is nothing special to handle when importing them either.

### Seeding a mask

Masks are the one geometry `createAnnotationFromGeometry` cannot build — its
parameter type is `VectorGeometry`, so passing a mask is a compile error rather
than a runtime surprise. A mask's geometry is only a bounding-box summary; the
pixels are separate, so there is nothing to build from geometry alone.

Paint the pixels into a buffer and use `createMaskAnnotation`:

```ts

const buffer = new BoundedDenseMaskBuffer({ imageWidth: 600, imageHeight: 800 });
for (const [x, y] of foregroundPixels) buffer.set(x, y, 1);

actions.addAnnotation(
  createMaskAnnotation(buffer.snapshot(), { imageId, contextId, label: 'lesion' }),
);
```

If your source is already COCO RLE, decode it instead of replaying pixels — a
`MaskSnapshot` is exactly what `createMaskAnnotation` takes. `decode` is
optional on `MaskCodec` (an export-only format may omit it), so narrow before
calling:

```ts

const { decode } = cocoRleCodec;
if (decode) {
  actions.addAnnotation(createMaskAnnotation(decode({ size, counts }), { imageId, contextId }));
}
```

Importing a whole document of them is
[`deserialize(doc, { maskCodecs })`](#exporting-masks-in-another-format).

### Lower-level escape hatch

If you already hold a **Fabric object** (of a supported class) rather than raw geometry, you can build the envelope directly instead of going through `createAnnotationFromGeometry`:

```ts

  getFabricOptions,
  serializeFabricObject,
  getGeometryFromFabricObject,
  buildFabricObjectFromGeometry,
} from '@osdlabel/solid';

// From an existing Fabric object → annotation pieces:
const rawAnnotationData = serializeFabricObject(obj); // envelope
const geometry = getGeometryFromFabricObject(obj, 'polygon'); // image-space geometry

// Or the inverse — geometry → Fabric object (what createAnnotationFromGeometry uses internally):
const fabricObject = buildFabricObjectFromGeometry(geometry, getFabricOptions(style, id));
```

These read/produce the same five Fabric classes (`Rect` / `Circle` / `Line` / `Polyline` / `Polygon`). `buildFabricObjectFromGeometry` and `createFabricObjectFromRawData` also give a rectangle or circle the handles the library gives them (side handles that only scale on a rectangle, uniform corners only on a circle), which Fabric does not save; if you revive an annotation's object some other way, such as `deserializeFabricObject`, and put it on a canvas, call `applyShapeControls(obj, geometry.type)` first, and set its caching the way the library does with `obj.set({ objectCaching: vectorObjectCaching(obj) })`, without which it pans and zooms more slowly ([Object caching](/osdlabel/guides/osd-fabric-integration/#object-caching)). If you later change that object's paint with `set()`, set the caching again. The annotation `id` is registered automatically when an `Annotator` mounts; if you build and serialize Fabric objects entirely outside any viewer, call `initFabricModule()` once first so the `id` survives `toObject()`. (`createAnnotationFromGeometry` guarantees this for you regardless.)

## Validation

The library provides comprehensive Valibot schemas for annotation validation in the `@osdlabel/validation` package:

```tsx

if (v.safeParse(BaseAnnotationSchema, unknownData).success) {
  // unknownData is basically valid BaseAnnotation
}
```

Validation checks include:

- Required string fields (`id`, `imageId`, timestamps)
- Geometry type and shape validation
- Numeric bounds checking (coordinates, dimensions)
- Extension fields (when composed into a custom schema, or passed to [`deserializeWithExtensions`](#keeping-your-own-fields))
- A versioned document's `format` and `version` (`AnnotationDocumentSchema`, which `deserialize` uses)
- That a mask geometry has a mask payload, and a vector geometry a Fabric one (`OsdAnnotationSchema`, which is what `deserialize` uses)
- That the saved Fabric object is the class that paints the geometry's type (also `OsdAnnotationSchema`; see [above](#geometry-and-the-saved-fabric-object))
- That the `toolType` is a tool that draws the geometry's type (also `OsdAnnotationSchema`; see [Choosing a `toolType`](#choosing-a-tooltype))

`OsdAnnotationCrossFieldSchema` runs the last three checks alone, on an entry as written: it is what `deserialize` runs before it decodes any mask ([Importing annotations](#importing-annotations)). It counts every payload that is not Fabric as a mask payload, and holds that payload's geometry, which decoding replaces, to a mask geometry or none. Any other field that is missing or of the wrong type it leaves to `OsdAnnotationSchema`. Every entry it refuses, `OsdAnnotationSchema` would refuse as written too, so it never refuses an entry `OsdAnnotationSchema` accepts as written. It does not replace it: it lets a mask payload omit its geometry and does not check a mask geometry's numbers, which decoding supplies.

## Listening to changes

The `onAnnotationsChange` callback fires whenever annotations are added, updated, or deleted:

```tsx
<AnnotatorProvider
  onAnnotationsChange={(annotations) => {
    // annotations: Annotation[] — the same flat document serialize() would produce.
    // No need to call serialize() yourself; persist this array directly.
    saveToBackend(annotations);
  }}
>
  {/* ... */}
</AnnotatorProvider>
```

## Annotations that cannot be rendered

`deserialize` validates the Fabric payload in each annotation's `rawAnnotationData`, including its object type, that type's key fields and that the type matches the geometry's, so a document that passes it will almost always render. Annotations passed to `loadAnnotations` or `initialAnnotations` aren't validated, though, so they can hold a payload Fabric can't rebuild: one that is malformed, or names a class your build doesn't register.

Such an annotation is skipped on the canvas and stays in state, and every other annotation on the image still renders. Its decorations, such as labels and measurements, are derived from its geometry rather than from the canvas object, so they still appear where the shape would be. By default it is reported with a `console.warn` naming the annotation and its image. Pass `onAnnotationRenderError` to handle it yourself:

```tsx
<AnnotatorProvider
  onAnnotationRenderError={({ annotation, error }) => {
    // annotation: the skipped Annotation; error: what rebuilding it threw.
    reportToMonitoring(`Annotation ${annotation.id} could not be rendered`, error);
  }}
>
  {/* ... */}
</AnnotatorProvider>
```

`<Annotator>` takes the same prop. It is called once per skipped annotation, each time the image's annotations are rebuilt. If your handler throws, the error is logged with `console.error` and the other skipped annotations are still reported.

## Getting all annotations

Use `getAllAnnotationsFlat()` to extract a flat array from the state at any time:

```tsx

const { annotationState } = useAnnotator();
const allAnnotations = getAllAnnotationsFlat(annotationState);
```

---

# Segmentation Brush

Every other osdlabel tool produces **vector geometry** — a rectangle is four
numbers, a polygon is a list of points. The segmentation brush produces
**pixels**. You paint a region freehand, adjust the brush size, erase parts of
it, and the result is a raster mask attached to the annotation.

That difference runs deeper than the tool, so this guide covers both: how to use
the brush, and how mask data is represented at each layer — which is what you
need to know before you wire masks into a downstream system.

Examples use `@osdlabel/solid`; the API is identical in `@osdlabel/react`.

## Enabling the brush

The brush is a tool like any other — add `segmentationBrush` to a context's
`tools` and it appears in the toolbar:

```tsx
const contexts: AnnotationContext[] = [
  {
    id: createAnnotationContextId('lesion'),
    label: 'Lesion',
    tools: [{ type: 'segmentationBrush', maxCount: 5 }],
  },
];
```

`maxCount` limits how many mask **annotations** the context may hold, not how
many strokes you may paint: refining the selected mask never creates an
annotation, so it does not count against the limit. At the limit the brush
stays enabled while a mask it can refine is selected — one of the active
context's masks on the current image — and every stroke refines that mask,
wherever it lands, growing its box; New mask is disabled, its title saying why,
and its key does nothing. With nothing refinable selected the brush is disabled
like any other tool at its limit, and the annotator switches to the select
tool; selecting a mask enables it again.

## Using it

| Gesture                | Effect                                         |
| ---------------------- | ---------------------------------------------- |
| Drag                   | Paint                                          |
| Alt + drag             | Erase                                          |
| `Erase` toolbar toggle | Erase without holding a modifier               |
| `]` / `[`              | Grow / shrink the brush                        |
| Brush slider           | Set the radius directly                        |
| `b`                    | Activate the brush                             |
| `n` / `New mask`       | Make the next stroke start a separate mask     |
| `Escape` (mid-stroke)  | Abandon the stroke, leaving the mask unchanged |

Alt-to-erase follows QuPath's brush (CVAT erases with a separate tool). The toolbar toggle is
sticky, for when you are erasing for a while.

The mid-stroke cancel is the `cancel` shortcut, the same key that clears the
selection between strokes. While a stroke is open, Delete is ignored (press it
again after releasing), so the mask being refined cannot be deleted out from
under it.

Anything else that takes the brush away mid-stroke **commits** what has been
painted so far, as releasing would: a tool shortcut or button, a change to a
context without the brush, another active cell or image, or a grid change. The
mask belongs to the image and context the stroke began in. A change to another
context that has the brush does not interrupt the stroke, which still lands in
the context it began in.

Unmounting the whole annotator drops an open stroke instead, and
`onAnnotationsChange` is not called for it. Nor, but for two rare cases, is any
other callback: with React before 19.2, when the annotator is removed while a
`<Suspense>` around it shows its fallback, and in Solid, when the annotator is
removed in one transition while another that removes its cell is still pending, a
brush callback such as `onCoarsen` can still run.

**Loading annotations mid-stroke.** `actions.loadAnnotations` keeps the open
stroke, for the user's release to commit, when it is painting a new mask or when
the mask it refines is still there and unchanged: the same id, image and context,
with the same stored pixels, resolution and tint. So an autosave that loads its
own result back does not cost the user a stroke. If the mask is gone or changed,
the stroke is dropped, and so is a new mask if the load filled its context's
`maxCount`. A selection naming an annotation that was not loaded is cleared.

Once annotations have been loaded under a stroke, only the release commits it,
and only in the context it began in. A change of image, tool, context, cell or
grid drops it, since the load may have been another document. One case is not
caught: a user still painting when another document is loaded that shows the same
image id, with the button released afterwards. A new mask then lands in the new
document, and so does a refining stroke if that document holds an identical mask
under the same id.

:::caution[Switching documents]
A change of image commits the open stroke, so the order of a document switch
matters. Reassigning a cell's image **before** loading the new document reports
the old document's stroke to `onAnnotationsChange` when your code may already
consider the new one current, and save it there. Call `actions.loadAnnotations`
(with `{}` if the new annotations are not ready) before
`actions.assignImageToCell`, or mount one annotator per document, with a `key` in
React or a keyed `<Show>` in Solid. Either way, capture the document's id when the
annotator mounts, rather than reading a value that moves inside
`onAnnotationsChange`.
:::

On a tablet, a hand resting on the glass does not paint. A touch that lands
while the pencil is down is ignored, and so is one the platform rejects as a
palm: iPadOS cancels it a moment after it lands, and a cancelled stroke is
discarded rather than committed. If the pencil lands before that happens, the
touch is still taken as the palm and the pencil's stroke paints alone. A finger
left on a touchscreen while you paint with the mouse is treated the same way:
the mouse's stroke paints, and the finger nothing.

### The radius is in image pixels

Not screen pixels. A radius of 20 means 20 image pixels whether you are zoomed
out to the whole slide or in at 40×, so the disc it paints is the same size on
the image either way. This is what makes a mask reproducible: replaying the same
strokes at a different zoom paints the same pixels. The cursor ring shows the true footprint, so it grows on screen as you
zoom in.

### Painting into an existing mask

Which mask a stroke paints into is **explicit**; the brush never guesses from
where you press. A stroke **refines the selected mask** if one is selected in
the active context, and otherwise **starts a new one** — which is then
selected, so the stroke after that continues refining it rather than stacking a
second annotation.

**To start a separate mask, use New mask.** The `New mask` button beside
`Erase`, or the `n` key (`KeyboardShortcutMap.newMask`), deselects and keeps
the brush, so the next stroke creates a mask — even one overlapping the first.
The button shows as pressed whenever the next stroke will create a mask, which
is the cue on touch and pen, where there is no hover. `Escape` between strokes
also deselects, but a second press leaves the brush; New mask never does.

**The cursor says the same thing.** The ring is solid when the next stroke will
refine the selected mask and dashed when it will create one, its line and dashes
a fixed size on screen at every zoom. When the stroke would paint a mask at a
downsample above 1, the ring is drawn as the cells one dab sets rather than as a
circle, since that is all the precision the mask has there. It is hidden while
the pointer is off the image, except that changing the radius from there, as
with the slider, shows it for a moment where the pointer left.

**To switch which mask you are refining, use the select tool.** While the brush
is active nothing on the canvas is clickable — the overlay puts it in a `paint`
mode where objects are inert, so that a stroke over a shape paints instead of
dragging it. Press `v`, click the mask you want, then press `b` and keep
painting.

**If a stroke went into the wrong mask,** erase it back out of that mask (Alt +
drag over it, or the `Erase` toggle), or, if it started a mask you did not
want, select that mask and press Delete. There is no undo yet
([#242](https://github.com/osdlabel/osdlabel/issues/242)).

Two consequences worth knowing:

- Erasing a mask's last pixel deletes the annotation. An empty mask renders
  nothing and cannot be clicked, so leaving it would strand an invisible
  annotation that still counted against `maxCount`.
- A mask selected in a _different_ annotation context is not a valid target.
  Selection is global, but a stroke must not reach into a context you are not
  working in — that annotation may not even be displayed. The brush starts a
  new mask instead.

### Telling the selected mask apart

Every mask renders in its own tint, so with several on an image nothing marks
the one the next stroke will refine — a mask has no handles to show. While a
mask is selected, the **others are dimmed** to 40% of their opacity; with
nothing selected, all masks render as they are. Both bindings do this by
default, and the dimming is a per-object opacity, so a selection change costs
no decoding.

Tune it, or recolour the selected mask too, with `brushOptions.maskStyle`:

```tsx
<Annotator
  brushOptions={{
    maskStyle: {
      unselectedOpacity: 0.25, // default 0.4; 1 turns dimming off
      selectedFill: 'rgba(255, 193, 7, 0.6)', // optional
    },
  }}
/>
```

`selectedFill` is display only: the mask's recorded `fill` is untouched, so what
you export is what you painted. The brush's live preview paints in the selected
tint while refining, so the mask does not flash a different colour for the
length of a stroke. Recolouring re-decodes the two masks whose tint changed —
the one that lost the selection and the one that gained it — and swaps them in
place.

That decode is the cost of `selectedFill`, paid on the main thread at each
selection change and growing with the mask's box: about 0.1 seconds for a mask
of 4000 × 4000 cells in our measurements, so twice that when the selection moves
between two such masks. Dimming alone costs no decoding, so leave `selectedFill`
unset if your masks are large and clicks must feel instant.

## How a mask is stored

Masks pass through three representations. The split is the point: what is fast
to paint into is not what is compact to keep in state, and neither is what a
downstream system wants to read.

| Layer              | Form                                      | Why                                           |
| ------------------ | ----------------------------------------- | --------------------------------------------- |
| Painting (runtime) | mutable dense `Uint8Array` over the bbox  | fast stamping, no allocation per frame        |
| Annotation state   | canonical RLE in `rawAnnotationData`      | immutable, cheap to diff, codec-independent   |
| Export             | pluggable `MaskCodec` — COCO RLE built in | you pick the format; we are not locked to one |

### Geometry is not the mask

For every other tool, `annotation.geometry` _is_ the annotation — a rectangle's
geometry reconstructs the rectangle exactly. Masks break that invariant:

```ts
interface MaskGeometry {
  readonly type: 'mask';
  readonly origin: Point; // bbox top-left, image-space px
  readonly width: number; // bbox size, image px
  readonly height: number;
  readonly pixelCount: number; // image pixels covered — exact area, O(1)
  readonly downsample?: number; // image px per stored cell; absent means 1
}
```

That is a **summary**, not the shape. The pixels live in
`annotation.rawAnnotationData`. A mask is not reconstructible from its geometry
alone.

This is why anything that builds a shape _from_ geometry —
`createAnnotationFromGeometry`, `buildFabricObjectFromGeometry` — takes
`VectorGeometry` (`Exclude<Geometry, MaskGeometry>`). Passing a mask is a
compile error, not a runtime surprise, and the error points at the mask-aware
helpers:

```ts

const annotation = createMaskAnnotation(snapshot, { imageId, contextId });
```

The snapshot must lie inside the image it names — integer box, integer origin,
no overhang. A `BoundedDenseMaskBuffer` cannot produce anything else, because
it clips every write to the image; a snapshot you assemble yourself can, and
`createMaskAnnotation` throws a `RangeError` rather than accept it. That is
deliberate: the same check runs on the way back in, so a mask admitted here
would be one that disappears on reload.

What geometry _does_ buy you is an exact area. `pixelCount` is the true count of
set pixels, so a mask's area measurement is more accurate than a traced
polygon's approximation of the same region.

### The canonical payload

State always holds osdlabel's own encoding, never a downstream one:

```ts
{
  format: 'osdlabel-mask',
  data: {
    x, y, width, height,        // bounding box placement, image-space px
    imageWidth, imageHeight,    // full image size, which COCO RLE needs
    counts: '...',              // base64 LEB128 run lengths, row-major, over cells
    fill: 'rgba(...)',          // optional tint; the Annotator does not write one
    downsample: 4,              // optional; image px per cell, absent means 1
  }
}
```

Masks the Annotator writes carry **no `fill`**: it records no tint, so every
such mask renders in the default tint, `DEFAULT_MASK_FILL`
(`rgba(33, 150, 243, 0.45)`). That makes the default part of how saved
documents look. osdlabel treats it as fixed, because changing it would recolour
every mask already saved. If you want a different colour, recolour at display
time with `brushOptions.maskStyle`, or write `fill` yourself (with
`createMaskAnnotation`'s `fill` option, say) on masks you create.

A mask may be stored at a power-of-two **downsample**, each cell standing for a
`d`×`d` block of image pixels. The brush starts every new mask at full
resolution, whatever the zoom. A stroke on an existing mask paints at that
mask's own downsample, or finer when the view is close enough to show it. At
the press, the brush picks the finest power of two no finer than an image pixel
per screen pixel, as long as the mask's box and the first dab fit the cap there,
and each side fits the 32,767 cells a canvas draws. In a context that does not
coarsen, the finer box must also leave three quarters of the cap free. If a
re-gridded stroke still outgrows the cap, the brush coarsens it back toward
the grid it started from rather than refusing it, so re-gridding never turns a
stroke that would have fitted into a refusal; that is lossless, and
`onCoarsen` is not called for it. One that outgrows the canvas side is
coarsened back the same way, rather than kept at the finer grid and drawn from
a mip, which would store four times the cells to show none of them; if
coarsening back fails, it is drawn from a mip and kept. Re-gridding replicates
each cell into the finer cells it covers, so the mask loses nothing. A coarse mask refined zoomed out stays
coarse, and the cursor's cells show the grid the press will paint on.
The box stays in image pixels at every downsample; the grid conventions are in
the [Serialization guide](/osdlabel/guides/serialization/#masks-at-a-downsample).

Deliberately not COCO. Baking a downstream format into annotator state would
contradict "open for extension", and COCO's column-major ordering and
signed-delta string encoding would leak into painting, rendering, and every
consumer that touches state. Conversion happens **only** at the serialization
boundary.

The `format` string is the payload's version. Readers drop fields of `data`
they do not know, so a `version` field inside it would go unseen by readers
already shipped, whereas an unknown `format` is refused. An incompatible change
to the layout ships under a new string, with a codec registered for the old
one, and `'osdlabel-mask'` means exactly this layout for good.

## Exporting

`serialize` takes an optional codec that re-encodes mask payloads on the way
out. Vector annotations are untouched:

```ts

const canonical = serialize(annotationState); // osdlabel's own encoding
const coco = serialize(annotationState, { maskCodec: cocoRleCodec });
```

:::caution[This is not a COCO dataset document]
`{ maskCodec: cocoRleCodec }` produces **osdlabel annotations whose mask
payloads are COCO RLE segmentations**. It does not produce a COCO file — there
are no `images`, `annotations`, or `categories` sections, and no category ids.
Assembling a real COCO document from these segmentations is your job;
`cocoBbox(snapshot)` and `cocoArea(snapshot)` give you the `bbox` and `area`
fields to go with each one.
:::

Re-encoding decodes each mask first, under the 64 Mi-cell cap, which no mask in
state can exceed: the cap is checked when a mask is painted, created and
imported. `serialize`'s `maxMaskCells` can lower it, so export fails fast on a
mask larger than you want to write; a higher value changes nothing.

Two COCO codecs ship built in:

- `cocoRleCodec` — `counts` as the compressed string `pycocotools` emits.
- `cocoRleUncompressedCodec` — `counts` as plain integers. Same ordering, easier
  to eyeball.

Both are column-major over the **full image** with `size: [imageHeight,
imageWidth]`, per the COCO spec.

### Downsampled masks and COCO

COCO's runs are always image pixels, so a [downsampled
mask](/osdlabel/guides/serialization/#masks-at-a-downsample) is exported as
the full-resolution mask it stands for, each cell written out as the pixels it
covers. Nothing in the segmentation records the downsample: the exported
annotation's **`geometry.downsample`** does, and it is what brings the mask
back coarse on import. If you assemble a COCO dataset from these
segmentations, keep that attribute alongside each one, and when you rebuild an
annotation from one, keep it in a mask geometry. Decoding supplies the rest,
so `{ "type": "mask", "downsample": 4 }` is the least that geometry may say.
A geometry with no `type`, such as `{ "downsample": 4 }`, is not a mask
geometry, and `deserialize` refuses it. Omit the geometry instead and the mask
comes back at full resolution.

Expanding cells multiplies their runs by the downsample, so a small payload
with fine structure can ask for an enormous export. Export is therefore
bounded at `MAX_COCO_RUNS` (2²⁷ + 1) runs at every downsample: the worst case
of a full-resolution mask within the cell cap, so no full-resolution mask is
ever refused. A counting pass stops as soon as an export passes the bound, so
a refusal allocates nothing. Within the bound a coarse mask exports, even a
slow one: 6.7 kB of d=16 alternating cell rows needs 125 million runs, about
13 seconds and a 125 MB counts string. `countCocoRuns(raster)` tells you the
cost in advance, and a refused mask stays exportable in the canonical format,
which stores its cells.

`serialize` reports a refusal as a `SerializationError` whose `cause` is the
`CocoRunLimitExceededError` (with `runs`, `maxRuns` and `downsample`), so a
host can tell it apart by type. Where the runs come back as an array —
`snapshotToCocoCounts` and the uncompressed codec — and where a compressed
string is read back, the bound is `MAX_COCO_ARRAY_RUNS`: 112,813,858, the
array limit of Node 21–22's V8 (Node 24's is 2²⁷). The most extreme legal
masks are refused there by name, and export through `cocoRleCodec`.

### Verified against pycocotools

The compressed codec is checked against the reference implementation:
`packages/mask/tests/fixtures/pycocotools-golden.json` holds counts produced by
`pycocotools.mask.encode`, and the codec reproduces them byte for byte.

:::note[`pycocotools` limitations, if your images are very large]
`pycocotools`' C code misreads three kinds of mask when it reads one back. The
mask _moves_, and in the first and last cases its area can be wrong too:

- a run longer than 2³²−1, which it truncates to 32 bits — a small mask at the
  centre of a 100000×100000 image comes back near the top-left corner, and a
  truncated foreground run, such as one over the image's first 2³² pixels,
  loses area;
- a delta (`counts[i] − counts[i−2]`) below −2²⁹, which overflows its
  sign extension — three pixels on a 24,000×24,000 image, a huge gap then a
  short one, come back with the right area and the wrong box;
- a foreground pixel at column-major index 2³² or past it, because its box
  and area are summed in a 32-bit `uint`. Any image of more than 2³² pixels
  can reach it, an ordinary whole-slide size (anything larger than 65,536²): a one-pixel
  line across 100,000×80,000 comes back as a 53,687×7,297 box, and a large
  solid mask with the wrong area.

On an image of 2²⁹ pixels or fewer (`COCO_MAX_INTEROP_IMAGE_PIXELS`, about 0.54
gigapixels) none of these can happen. Past that it depends on the mask's runs, so
check them before exporting:

```ts

if (!isCocoInteropSafe(snapshot)) {
  // pycocotools would misplace this mask.
}
```

osdlabel itself encodes and decodes every case correctly, and **does not
refuse, clamp, or warn**: the output is valid COCO, and imposing a limit here
would be wrong for consumers whose tooling reads it correctly.
:::

## Importing

Give `deserialize` a registry of codecs and it converts recognised foreign
formats back to canonical before the full schema checks them:

```ts

const registry = createMaskCodecRegistry(cocoRleCodec);
const { byImage } = deserialize(json, { maskCodecs: registry });
```

Before it decodes anything, `deserialize` checks what each annotation declares
against itself: a mask payload, in any format, must declare a mask geometry or
none, a mask geometry needs a mask payload, and a mask geometry needs
`toolType: 'segmentationBrush'` (the rest of these checks are in the
[Serialization guide](/osdlabel/guides/serialization/#importing-annotations)).
Decoding then replaces the geometry with one read off the pixels, so this is
the only point at which a rectangle declared over a mask payload can be told
from a mask. A mask that declares no geometry is given one by decoding, and is
checked here as mask geometry, so it too needs the brush. A geometry that is
present but is no geometry at all (`null`, a string, `{ "type": "Rectangle" }`,
or `{ "downsample": 4 }`, which has no `type`) is refused. A document that
fails these checks is refused before any mask costs a decode, and that refusal
wins over what decoding would have reported: such an annotation refuses the
document even when its pixels are corrupt too, and a document over the decode
budget is refused for what was declared.

Every mask in the document is decoded on import — canonical ones included, not
just the foreign formats a codec handles. That does three things: it converts
what needs converting, it proves the payload is actually decodable rather than
deferring the failure to render time, and it lets geometry be **recomputed from
the pixels** instead of trusted from the document, so a stale or hand-written
bounding box cannot surface as a wrong area or a misplaced selection box.

A COCO payload has no downsample of its own, so `deserialize` decodes it at the
one the annotation's mask geometry declares in `downsample`, writing the runs
straight into cells — a 21,024×17,024-pixel region at d=16 is 1,314×1,064
cells, well within the cap that its image pixels would break. A payload that
is not constant within each cell cannot be stored at that downsample, and is
skipped with a reason saying so rather than decoded at full resolution or
rounded. Without a declared downsample, a COCO mask decodes at full
resolution.

Decoding is bounded. `maxMaskCells` caps the cells any single mask's box may
span (64 Mi, the saved format's own cap, which it can only lower; at downsample
`d` each cell is `d`×`d` image pixels) and `maxTotalMaskCells` caps the
document as a whole, charging each mask its box's cells (image pixels at
downsample 1) plus its run count. For a canonical payload that is the runs its
bytes hold, zero-length ones included, so padding a payload does not make it
cheap.

:::caution[The defaults are not an adversarial boundary]
Decode cost per cell varies about fortyfold with a mask's run structure, so a
budget generous enough for real documents still buys a crafted one seconds of
blocking. The defaults resolve that conflict toward not breaking real work.
**If you load documents you did not produce, set `maxTotalMaskCells`
explicitly** — sized to your own workflow, it turns the crafted case from a
minute into milliseconds.
:::

```ts
const { byImage, skipped } = deserialize(json, {
  maskCodecs: registry,
  maxMaskCells: 4_000_000,
  maxTotalMaskCells: 16_000_000,
});
```

A mask whose pixels cannot be decoded is **dropped, not fatal** — one corrupt
annotation should not cost you the other forty in the file. `deserialize` does
not throw for it: it leaves the mask out of `byImage` and lists it in
`result.skipped`, with its `id` and the `reason`. `skipped` is empty on a clean
load. **A host that does not check `skipped` loses masks silently**: the import
looks successful, and the masks are simply missing. Check it every time, and
decide what partial data means for you:

```ts
const { byImage, skipped } = deserialize(json, { maskCodecs: registry });
if (skipped.length > 0) {
  // Each entry is { id: string | null, reason: string }.
  for (const { id, reason } of skipped)
    console.warn(`Mask ${id ?? '(no id)'} not loaded: ${reason}`);
  // Refuse the import, warn the user, or keep the original file read-only;
  // do not save over it, or those masks are gone for good.
  showImportWarning(skipped.length);
}
```

A mask that is skipped is gone from the state you loaded, so **re-saving that
document drops it** — including a mask skipped only because you lowered
`maxMaskCells` below what it needs. Keep the original file if you import with
tight bounds and save afterwards.

Everything else still throws: a schema violation in an annotation that loads,
or a document that blows the decode budget, is a property of the file rather
than of one annotation in it, and loading part of it silently would be worse
than refusing. A skipped mask is never checked whole, so a fault in a field
the checks before decoding do not read, such as a missing `imageId`, is
dropped with it unreported. Once the masks are decoded, every annotation is
checked whole against `OsdAnnotationSchema`, which has the final word on what
loads.

Round-tripping through a codec is lossless for pixels but not for styling: the
render tint is an osdlabel field that COCO has nowhere to put, so re-imported
masks fall back to the default fill.

### Older versions cannot read a document that holds a mask

osdlabel 0.24.0 and every earlier release **throw** on any document that
contains a mask. Their `deserialize` validates the whole document at once, and
their schema knows neither `toolType: 'segmentationBrush'`, nor
`geometry.type: 'mask'`, nor a raw-data `format` other than `'fabric'`. So one
mask makes `deserialize` throw a `SerializationError`, and the document's vector
annotations are lost with it. Once users have saved masks, a host cannot roll
back to 0.24.0 or earlier and still open those documents. If an older consumer
must read a file, export it without its masks.

## Writing your own codec

`MaskCodec` is the extension point, in the same spirit as `DecorationProvider`:

```ts
interface MaskCodec<T = unknown> {
  readonly format: string;
  /** Opt in to downsampled masks; see below. */
  readonly encodesDownsampled?: boolean | undefined;
  encode(mask: MaskRaster): T;
  decode?(payload: T, options?: MaskDecodeOptions): MaskRaster;
}

interface MaskDecodeOptions {
  /** Refuse to decode a mask whose box is larger than this, in cells. */
  readonly maxCells?: number | undefined;
  /** For a format with no downsample of its own: decode at this one, or refuse. */
  readonly downsample?: number | undefined;
}
```

A codec sees a mask only through `MaskRaster`, a read-only view that makes no
promise about how the cells are stored — a dense buffer, the run lengths of a
decoded payload, or a tiled store:

```ts
interface MaskRaster {
  readonly cells: MaskCellBox; // the box, in cells: { x, y, width, height }
  readonly imageWidth: number; // the full image, in image pixels
  readonly imageHeight: number;
  readonly downsample: number; // image px per cell, a power of two
  readonly cellCount: number; // set cells
  get(cx: number, cy: number): 0 | 1;
  /** Disjoint spans of set cells, row by row; they may touch. `within` limits the walk. */
  forEachSpan(visit: (cy: number, x0: number, x1: number) => void, within?: MaskCellBox): void;
}
```

`forEachSpan` visits spans in row order, left to right, in absolute cell
coordinates (`x1` exclusive). Spans are disjoint but may touch — a decoded
payload splits a run where one of its runs ends, a tiled store at its tile
edges — so merge touching spans if you need maximal runs, as
`forEachLevel0Span` does. Pass a `within` window to visit only the spans
that intersect it, clipped to it; a raster may ignore the hint, so read through
`forEachCheckedSpan(raster, visit, within)` from `@osdlabel/mask` when you need
the clipping guaranteed — it also rejects spans that are empty, overlapping,
out of order or outside the box, rather than encode a wrong mask.

The box is in **cells**, which are image pixels only at downsample 1. That is
why a codec must opt in with `encodesDownsampled: true`: one written for
full-resolution masks would read a coarse mask's box as image pixels and place
it at a fraction of its true position, so `serialize` refuses to hand it one.
A format with no notion of a downsample can still take every mask by walking
image pixels instead — `forEachLevel0Span(raster, visit)` from `@osdlabel/mask`
visits the level-0 spans a raster covers, clipped edge cells included, without
expanding the box.

A codec that wants a plain array uses `toDenseSnapshot(raster, maxCells)`,
which gives the familiar row-major `Uint8Array` over the box, and returns one
through `denseRaster(snapshot)`:

```ts

const pngCodec: MaskCodec<{ readonly png: string }> = {
  format: 'png-base64',
  encode: (raster) => ({ png: encodePng(toDenseSnapshot(raster)) }),
  decode: (payload, options) => {
    const { width, height } = readPngHeader(payload.png);
    // Check the ceiling BEFORE allocating or scanning — a payload names its own
    // dimensions, so this is the only thing standing between an importer and a
    // document that decides for itself how much work it is worth.
    if (options?.maxCells !== undefined && width * height > options.maxCells) {
      throw new RangeError(`mask of ${width}x${height} exceeds ${options.maxCells} cells`);
    }
    return denseRaster(decodePng(payload.png));
  },
};
```

:::caution[Honour `maxCells`, or the import bounds do not apply to your format]
`options` is optional, so a codec that ignores it still compiles — and then
`deserialize`'s [`maxMaskCells` and
`maxTotalMaskCells`](#importing) silently do not bind it. `deserialize` passes
its **remaining budget** as `maxCells`, so checking it before doing work is
what makes those limits real. Check early: a codec that scans the payload first
and validates after has already spent the cost the bound exists to prevent.
:::

Omit `decode` for an export-only format. Registering it in a
`createMaskCodecRegistry(...)` is what makes `deserialize` able to read it back.

## Memory and very large images

Masks are stored cropped to the region you actually painted, growing on demand —
the same model CVAT (bbox-cropped masks) and 3D Slicer (per-segment extent plus
offset) settled on. Cost scales with what you paint, not with the size of the
image, which is what makes painting on a deep-zoom slide affordable.

There is a cap, and ordinary work reaches it. `brushOptions.maxCells` defaults
to 64 Mi cells (≈64 MB at one byte per cell), and it bounds a mask's **bounding
box**, not what is painted inside it. It counts cells, not image pixels: at
full resolution a cell is one pixel, and on a mask stored at downsample `d` a
cell is a `d`×`d` block, so the same cap covers `d`² times the image area. At
full resolution it is 8192×8192
image pixels at full resolution, about 2 mm square on a slide scanned at
0.25 µm a pixel. A solid region that size reaches it, and so do two dabs at
opposite corners of a larger area, whose bounding box spans everything between
them. A larger region is a separate mask.

```tsx
<Annotator
  brushOptions={{
    maxCells: 16 * 1024 * 1024,
    onCapacityExceeded: (error) => toast(error.message),
  }}
/>
```

`maxCells` **lowers** the cap; it cannot raise it. 64 Mi (67,108,864) cells
per mask, `MAX_MASK_CELLS`, is the cap of the saved format itself, not a
default: rendering, export, and the validation schema all enforce it, and the
schema's copy is a module constant rather than a per-call option, so a document
holding a larger mask is not one osdlabel can read, whatever options the
reader passes. A larger value is clamped, because honouring it would let you paint a
mask that could not then be rendered, exported, or loaded back. The same bound
is checked on write: `encodeCanonical`, `createMaskAnnotation` and
`maskAnnotationFields` throw `MaskCapacityExceededError` for a box past it, so
no path through the library produces a payload a reader would refuse.

The cap is on the one-byte pixel buffer. Rendering a mask, and the live preview
while painting, use a four-byte RGBA raster, and an engine can refuse a canvas
long before the cap is reached: iOS Safari draws about 16 megapixels of area.
So a mask is drawn under a **display budget**, `DEFAULT_MAX_MASK_CANVAS_PIXELS` (16 Mi,
4,096²). A mask with more cells is drawn from a display mip: halved by the
majority rule (`majorityCoarsen`) until it fits, and placed at `d · 2^k`, so it
covers the same image region and is only blockier at high zoom. The stored
mask, and everything exported, are untouched. `brushOptions.maxCanvasPixels`
moves the budget: raise it where the engine allows, or set `Infinity` to lift
it. `Infinity` lifts only the area budget: a mask more than 32,767 cells wide or
tall is still drawn from a mip, since no canvas draws that side. Changing it redraws the cell's masks. A mask past the budget is drawn from that
coarser copy at every zoom, so a feature thinner than a mip cell, such as a
one-pixel line or a one-pixel gap, may not show. The majority rule drops thin
lines and fills thin gaps alike, so the drawing stays unbiased, and the stored
mask is unchanged. A mask made only of such features, whose mip keeps no cell
at all, is not drawn blank: it is reported through `onAnnotationRenderError`
as a `MaskDisplayMipEmptyError`, and the rest of the image renders. Drawing just the visible region at full resolution is the
proper fix, and belongs with
[#158](https://github.com/osdlabel/osdlabel/issues/158).

The live preview grows ahead of the stroke, so it is not rebuilt at every step.
Its level is chosen first, from the mask's own box (the stroke's buffer rounded
out to its growth chunks, or what can have been painted when that rounding alone
would cost a level): the level the renderer will draw the committed mask at.
The margin is then measured in that level's cells and never takes the
preview's canvas past the display budget or the canvas side, so the margin
never makes the preview coarser than the committed mask, under any budget. It
is also capped at twice the canvas the mask itself is drawn on, or 16 Mi when
that is more, so a raised budget does not buy a preview many times its mask;
at or under the default budget that cap is the budget itself. Within the cap
the margin still scales with the mask, so growth stays geometric. No margin is
spent on a side the image edge clips.

The preview never draws a canvas past the display budget or the canvas side
either. A mask that fits the budget is previewed in full, whatever the budget,
so the commit is drawn from the preview's own pixels rather than decoded and
re-rasterized. Once the mask's box would pass the budget, the preview is drawn
from a display mip of the stroke, exactly as the committed mask is: the
smallest power of two that fits, each mip cell decided by the same majority
rule, and scaled up to the image pixels it covers. Only what is drawn is
coarser; the stroke paints into its buffer at full resolution, and what it
commits is the same as with no budget at all. Each move redraws only the mip
cells it touched, and a growth that moves the preview to a coarser level
redraws it from the buffer. A paint stroke is previewed at the committed
mask's level; an erase that shrinks the mask's box can leave the committed
mask a level finer than its preview was. On an iPad this is what keeps a
stroke past 4,096² visible while the pointer is down: a canvas past the budget
is drawn blank there. A preview the engine still refuses to allocate is
reported through `onCapacityExceeded`, and the stroke is abandoned with the
mask unchanged.

Because the preview is the committed mask's display mip, it shares that mip's
limit: a stroke past the budget made only of features thinner than a mip cell
(a one-pixel line drawn zoomed far out, say) shows nothing while the pointer is
down, since its mip keeps no cell. It is still committed on release, at full
resolution, and the cell then reports it through `onAnnotationRenderError` as
a `MaskDisplayMipEmptyError`, like any such mask. Drawing the preview's mip
more generously would make the stroke look different while painting from once
lifted, so it is not done.

A canvas also has a longest side: Firefox draws none past 32,767 pixels
(Chromium's limit is 65,535), and past it a canvas is allocated but drawn
blank. A mask is one canvas pixel per cell, so a long strip can reach that well
inside the cell cap — 70,000×900 is 63 million cells, about 60 Mi. The
renderer draws such a mask from a mip as well, coarse enough that each side
fits (`MAX_MASK_CANVAS_SIDE`), and so does the brush's live preview: a long
drag zoomed far out on a whole-slide image is drawn coarser while painting,
then committed at full resolution, rather than refused. `onCapacityExceeded`'s
argument is a `BrushCapacityError` (a `MaskCapacityExceededError` or a
`MaskCanvasTooLargeError`). Both the brush and the renderer throw
`MaskCanvasTooLargeError` only when not even the coarsest mip fits, which a
valid mask reaches only under a budget of a few pixels. The cell reports the
renderer's through `onAnnotationRenderError` and renders the rest.

A stroke that would exceed the cap is **abandoned whole** — the buffer is grown
before any pixel is written, so the mask is left exactly as it was rather than
half-painted. `onCapacityExceeded` is your only chance to tell the user why
nothing happened.

### Coarsening a mask that outgrows the cap

A context can let a stroke **coarsen** its mask instead of being refused. Set
`brush.maxDownsample` on its `segmentationBrush` constraint:

```ts
const contexts: AnnotationContext[] = [
  {
    id: createAnnotationContextId('tumour'),
    label: 'Tumour regions',
    tools: [{ type: 'segmentationBrush', brush: { maxDownsample: 16 } }],
  },
];
```

When a step of a stroke would pass the cap, the brush halves the stroke's mask
(each coarse cell standing for 2×2 of the old ones), redraws the preview on the
coarser grid, and paints the step again, as many times as it takes, up to
`maxDownsample`. Past that the whole stroke is refused, as without it, and the
message names `maxDownsample`. A coarsened mask covers the same region at a
coarser grid, so detail finer than its cells is gone. Its edges step at the cell
size, and a later stroke paints at that grid unless it is made close enough in
to re-grid finer (above). `maxDownsample` is a power of two up to 2^16; 1, the
default, and any other value mean "refuse at the cap", as before.

`brushOptions.onCoarsen` is called after a coarsened stroke is written, with
the annotation, image, context and the downsample before and after
(`CoarsenEvent`). It is not called when a stroke re-grids a mask finer. Use it
to tell the user their mask lost resolution:

```tsx
<Annotator
  contexts={contexts}
  brushOptions={{
    onCoarsen: ({ from, to }) => notify(`Mask coarsened from ${from}x to ${to}x to fit`),
  }}
/>
```

The built-in rule, `majorityCoarsen`, sets a coarse cell when most of its
children are set and breaks a 2-of-4 tie by the cell's parity. It keeps area
unbiased and is exact on a block of four equal children. That's why coarsening
a mask that was just re-gridded finer returns it unchanged, instead of
eroding it a little on every cycle.

Measured on the 2,079 CAMELYON16 tumour polygons that fit the cap (NCRF's
conversion of the training and validation annotations), rasterized at full
resolution and coarsened 2×2 at a time, its pooled Dice against the original
is 0.99924, 0.99834, 0.99651 and 0.99307 at d = 2, 4, 8 and 16. That's within
0.0006 of sampling each cell's centre once at the final resolution, and
ahead of it at d=2. Its median signed area error stays under
0.06%, and no lesion is lost. "Any of four" (OR) reaches only 0.99288 at d=8,
with a +8% area bias. A unit test paints random lesions stroke by stroke
through the brush, coarsening as it overflows, and holds it to its own bounds:
pooled Dice within 0.001 of one-shot sampling and a median signed area error
within ±0.1% at every d up to 16, and no lesion lost at d up to 8. A host may supply its own as
`brushOptions.coarsen` (a `CoarsenStrategy`: a raster in, the raster at twice
its downsample out). It must meet the contract `verifyCoarsenStrategy` checks:

1. it is deterministic, whatever box holds the cells: it pairs children on the
   grid, not from the box's origin;
2. it returns a valid coarsening, at twice the downsample, on the same grid,
   with nothing set outside the source's box;
3. it undoes re-gridding: a mask replicated one step finer (`refineRaster`)
   coarsens back to itself, from an odd box origin too.

```ts

const violations = verifyCoarsenStrategy(myStrategy); // [] when it holds
```

The strategy runs at most once per overflow, between pointer events, so a
slower one delays one segment rather than every one. Changing
`brushOptions.coarsen` or `brushOptions.onCoarsen` never rebuilds the tool or
drops a stroke in progress. A strategy that throws, or whose result is at the
wrong downsample, on another image, or outside the source's box rounded out to
the coarse grid, refuses the stroke once through `onCapacityExceeded`, with its
error as the refusal's `cause`, and the mask is unchanged. Those are the parts
of the contract the brush checks as it paints; `verifyCoarsenStrategy` checks
the rest, so run it on a strategy before shipping it. So does a paint
stroke whose coarsening would leave the mask empty, every feature being smaller
than a coarse cell: committed, it would delete the annotation. osdlabel's
precision bounds are measured for `majorityCoarsen` only: another strategy's
quality is yours to judge.

On an iPad, also lower `maxCells` to 16 Mi, the canvas area iOS Safari draws.
Then a coarsening context coarsens before the preview passes it, instead of
refusing.

## Not in this version

- **Undo/redo.** osdlabel has no undo anywhere yet; the brush does not add one.
  A stroke is committed on pointer-up, or when a change of tool or context
  interrupts it, so `Escape` mid-stroke is the only way back.
- **Cross-annotation exclusivity.** Masks may overlap. Each annotation owns its
  own pixels, which maps directly onto COCO instance segmentation; painting into
  one never erases from another.
- **Raising the 64 Mi-cell ceiling** (8192×8192 cells; image pixels at full
  resolution). It is fixed for now (#155), because the
  validation schema enforces it as a module constant. Making it configurable
  means threading a bound through validation, rendering, and export together.
- **Sub-pixel or feathered edges.** Pixels are binary. The mask is rendered with
  `imageSmoothing: false`, so it looks blocky at high zoom — which is honest
  about what the data is.

---

# Keyboard Shortcuts

osdlabel is designed for high-throughput annotation tasks with a comprehensive set of keyboard shortcuts.

<MinimalViewerDemoWrapper />

## Default shortcuts

| Key                    | Action                                                                |
| ---------------------- | --------------------------------------------------------------------- |
| `v`                    | Select tool                                                           |
| `r`                    | Rectangle tool                                                        |
| `c`                    | Circle tool                                                           |
| `l`                    | Line tool                                                             |
| `p`                    | Point tool                                                            |
| `d`                    | Polyline (draw) tool                                                  |
| `f`                    | Free hand path tool                                                   |
| `b`                    | Segmentation brush tool                                               |
| `Escape`               | Deselect annotation, then deactivate tool                             |
| `Delete` / `Backspace` | Delete the selected annotation (see below)                            |
| `1`–`9`                | Activate grid cell by position (ignored if the grid has no such cell) |
| `=` / `+`              | Add a grid column                                                     |
| `-`                    | Remove a grid column                                                  |
| `]`                    | Add a grid row                                                        |
| `[`                    | Remove a grid row                                                     |
| `]` / `[`              | Grow / shrink the brush (brush active)                                |
| `n`                    | New mask: deselect, keeping the brush (brush active)                  |
| `.` / `>`              | Activate the next annotation context                                  |
| `,` / `<`              | Activate the previous annotation context                              |

### Which annotation Delete deletes

`Delete` and `Backspace` leave the selected annotation alone when it belongs to a context other than the active one (or none is active), since it is read-only then, and when no grid cell shows its image. That includes an annotation your code selected with `actions.setSelectedAnnotation`. To delete one anyway, call `actions.deleteAnnotation(id, imageId)`, which checks neither.

### Brush size and the grid-row keys

`]` and `[` do double duty. While the segmentation brush is the active tool it
takes them first — through `activeToolKeyHandlerRef`, which runs before the
global map — and they grow or shrink the brush. Every other time, they add and
remove grid rows.

This is deliberate: while you are painting, resizing the brush is far likelier
to be what you meant than resizing the grid. The step is proportional (25% of
the current radius, minimum 1px), so the keys stay useful at both a 2px and a
200px brush, and the value is clamped to `MIN_BRUSH_RADIUS`/`MAX_BRUSH_RADIUS`.

If you would rather keep the grid keys unconditional, rebind either side —
both come from the shortcut map:

```tsx
<Annotator
  keyboardShortcuts={{
    increaseBrushRadius: '+',
    decreaseBrushRadius: '_',
  }}
/>
```

### New mask

While the segmentation brush is the active tool, `n` (`newMask`) deselects and
keeps the brush, so the next stroke starts a separate mask instead of refining
the selected one. It does what the first `Escape` does, but a second press never
leaves the brush. Outside the brush it does nothing, and so it does at the
context's `maxCount`, where the New mask button is disabled. It is ignored while
a stroke is open, as `Delete` is: press it again after releasing. `Shift+N` is
still `toggleNegative`, mid-stroke too.

### Annotation context cycling

`.` and `,` step through the `contexts` array in the order you configured it,
wrapping around at both ends. This is the keyboard equivalent of picking an
entry in the [`ContextSwitcher`](/osdlabel/guides/components/#contextswitcher) — nothing else about
the session changes.

Contexts scoped to other images (via `AnnotationContext.imageIds`) are skipped,
so cycling only ever lands on a context that is usable on the image in the
active cell. If the currently active context is itself scoped out of that image,
`.` enters the ring at the first usable context and `,` at the last.

The active tool is deliberately left selected across a switch. If the new
context disallows it, the toolbar shows it disabled and the draw is rejected —
the same enforcement that applies when you pick a context from the UI.

```tsx
const contexts = [
  { id: createAnnotationContextId('lesions'), label: 'Lesions', tools: [{ type: 'rectangle' }] },
  { id: createAnnotationContextId('landmarks'), label: 'Landmarks', tools: [{ type: 'point' }] },
];

// Pressing `.` with 'lesions' active makes 'landmarks' the active context.
<Annotator images={images} contexts={contexts} />;
```

### Polyline tool shortcuts

| Key      | Action                      |
| -------- | --------------------------- |
| `Enter`  | Finish as open polyline     |
| `c`      | Close as polygon            |
| `Escape` | Cancel polyline in progress |

### Free hand path tool shortcuts

| Key      | Action                                         |
| -------- | ---------------------------------------------- |
| `Shift`  | Hold while drawing to produce an open polyline |
| `Escape` | Cancel stroke in progress                      |

## Customizing shortcuts

Pass a `keyboardShortcuts` prop to override any default binding:

```tsx
<AnnotatorProvider
  keyboardShortcuts={{
    rectangleTool: 'b', // 'b' for box instead of 'r'
    circleTool: 'o', // 'o' for oval instead of 'c'
    delete: 'x', // 'x' to delete instead of Delete
  }}
>
  {/* ... */}
</AnnotatorProvider>
```

Or via the `Annotator` component:

```tsx
<Annotator images={images} contexts={contexts} keyboardShortcuts={{ rectangleTool: 'b' }} />
```

Unspecified keys keep their default bindings. See [`KeyboardShortcutMap`](/osdlabel/api/reference/osdlabel/viewer-api/interfaces/keyboardshortcutmap/) for all available keys.

The prop can change after mount, so a host can let users rebind keys. A new binding takes effect on the next keypress, in SolidJS and React alike. The bindings are compared by value, so an inline object literal that a re-rendering parent re-creates with the same keys changes nothing. A genuine change rebuilds the active tool, which discards a path being drawn, so change bindings from settled state, such as a settings dialog, rather than mid-stroke.

## Suppressing shortcuts

Shortcuts are automatically suppressed when focus is in an `<input>`, `<textarea>`, or `contenteditable` element.

`Enter` and `Space` are also left alone when focus is on a button (a `<button>` or an element with `role="button"`): the browser turns them into a click on that button, so a shortcut acting on the same keypress would make one press do two things. `Enter` is the polyline-finish key, so pressing a focused button mid-polyline used to finish the polyline as well. Every other key still reaches the shortcuts from a focused button, so tabbing through the toolbar does not switch off `r`, `Delete` or the grid digits.

Other focused controls keep the keys they act on in the same way:

- a `<summary>` keeps `Enter` and `Space`, which toggle its `<details>`;
- a `<select>` keeps `Space`, which opens it, and `Enter`, which opens it on macOS;
- a link (`<a href>` or `role="link"`) keeps `Enter`, which follows it.

This doesn't get in the way of finishing a polyline after you pick a context from a `<select>`: your first press on the image moves focus off the `<select>`.

The rule is exported as `shouldSkipKeyboardShortcut(target, key)` for hosts that run their own key handling alongside the annotator's.

A left-button press on the image moves keyboard focus to the viewer, as a click on the image would in any page (a `Ctrl`/`Cmd`-drag pan, or a right or middle press, leaves focus where it was). So if you pick a tool from the keyboard and then draw with the mouse, focus leaves the tool's button with your first press, and `Enter` finishes the polyline rather than pressing the button again. The same press blurs a text field of your own that had focus, so shortcuts resume once you start drawing.

The browser may draw its default focus ring around the image when the viewer takes focus this way. Chromium draws it when nothing else had focus, which is common on a first click, or when the element that had focus was showing its own focus ring, typically after keyboard use. A click on the image in navigation mode does the same. To match your own focus styling, target `.openseadragon-canvas`:

```css
.openseadragon-canvas:focus-visible {
  outline: 2px solid #2196f3;
  outline-offset: -2px;
}
```

`Escape` is additionally ignored whenever an element is displayed fullscreen, including one your own app put there. The browser exits fullscreen on `Escape` and the keypress cannot be intercepted, so acting on it as well would make one press do two unrelated things. Every other shortcut keeps working while fullscreen. See [Fullscreen](/osdlabel/guides/basic-controls/#fullscreen).

## Toolbar buttons and focus

Clicking a button in the `Toolbar`, `ViewControls`, `GridControls` or `Filmstrip` does not move keyboard focus onto it. A focused button is re-activated by `Enter` and `Space`, which would collide with the annotator's global shortcuts — `Enter` finishes a polyline, so it would also re-fire whichever control was last clicked.

Keyboard operation is unchanged: `Tab` still reaches every control, and `Enter` / `Space` still activate a control focused that way. If you build your own control surface around the annotator, `preventButtonFocusSteal` is exported for the same purpose — attach it to your container's `onMouseDown`.

For additional suppression logic, use the `shouldSkipKeyboardShortcutPredicate` prop. It can only add suppression: it runs alongside the built-in rules above and cannot re-enable a key they leave to the focused element.

```tsx
<AnnotatorProvider
  shouldSkipKeyboardShortcutPredicate={(target) => {
    // Skip shortcuts when focus is inside a modal
    return target.closest('.modal') !== null;
  }}
>
  {/* ... */}
</AnnotatorProvider>
```

---

# Coordinate Systems

## Overview

osdlabel involves four coordinate systems. Understanding them is essential if you need to do custom coordinate conversions or build advanced overlay features.

```
Image-space (pixels)     →  stored in Annotation.geometry
        ↓  computeViewportTransform()
Fabric canvas-space      →  Fabric objects rendered here via viewportTransform
        =
Screen-space (CSS px)    →  mouse events, element positioning
        ↑  OSD internal
OSD Viewport-space       →  image width = 1.0, aspect-ratio-dependent
```

## Image-space

- **Origin:** Top-left of the full-resolution image
- **Units:** Pixels
- **Usage:** All annotation geometry is stored in this space

Image-space coordinates are stable regardless of zoom level. A point at `(500, 300)` always refers to pixel 500, 300 in the source image.

```ts
const geometry = {
  type: 'rectangle' as const,
  origin: { x: 100, y: 200 }, // image pixels; top-left of the box before rotation
  width: 300, // image pixels
  height: 150, // image pixels
  rotation: 0,
};
```

Decoration anchor points (`TextDecoration.anchor`, `LineDecoration.start` / `end`) are also stored in image-space. `TextDecoration.offset` is a screen-space pixel offset applied after the transform, so text labels remain a fixed distance from their anchor regardless of zoom. See the [Decorations guide](/osdlabel/guides/decorations/) for details.

## OSD Viewport-space

- **Origin:** Top-left of the viewport
- **Units:** Image width = 1.0, Y is aspect-ratio-dependent
- **Usage:** OpenSeaDragon's internal coordinate system

You generally don't interact with this directly. It's used internally by OSD for pan/zoom calculations.

## Screen-space

- **Origin:** Top-left of the browser viewport
- **Units:** CSS pixels
- **Usage:** Mouse events (`clientX`, `clientY`), element positioning

## Fabric canvas-space

- **Same as screen-space**, but Fabric objects are drawn using the `viewportTransform` matrix
- The transform maps image-space coordinates to screen-space at the current zoom/pan

## The viewportTransform

The overlay computes a 6-element affine matrix `[a, b, c, d, tx, ty]` that maps image-space to screen-space:

```ts

// Called internally on every OSD animation frame
const matrix = computeViewportTransform(viewer);
fabricCanvas.setViewportTransform(matrix);
```

This matrix encodes the current scale, rotation, and translation. Fabric uses it to render all objects — you store coordinates in image-space and the transform handles the rest.

## Coordinate conversion

The `FabricOverlay` provides conversion methods:

```ts
// Screen-space → Image-space
const imagePoint = overlay.screenToImage({ x: event.clientX, y: event.clientY });

// Image-space → Screen-space
const screenPoint = overlay.imageToScreen({ x: 500, y: 300 });
```

These are thin wrappers around OSD's `viewerElementToImageCoordinates()` and `imageToViewerElementCoordinates()`.

## Key principle

**Store in image-space, render via transform.**

Annotations are always stored in image-space pixels. The overlay's `viewportTransform` matrix handles the mapping to screen-space at the current zoom level. This means:

- Annotations are resolution-independent
- No coordinate recalculation needed on zoom/pan
- Serialized data is always in the same coordinate system regardless of viewport state

---

# Decorations

**Decorations** are derived, read-only visuals that osdlabel renders on top of your annotations: per-annotation text labels, computed measurements (area, perimeter, length, radius), connector lines between annotation pairs, and [rich DOM overlays](#dom-decorations) rendered by your own UI framework. They are not part of annotation state and are never serialized — they are recomputed from current state on every relevant change.

You drive them by passing one or more **providers** (pure functions) to `<Annotator>` via the `decorationProviders` prop. The library ships built-in providers for the common cases and lets you compose them or write your own.

This guide is framework-agnostic — examples use `@osdlabel/solid` but the API is identical in `@osdlabel/react`.

## Mental model

### Derived, not stored

A provider is a pure function of the form:

```ts
type DecorationProvider<E> = (ctx: DecorationContext<E>) => readonly Decoration[];

interface DecorationContext<E> {
  readonly annotations: readonly Annotation<E>[];
  readonly pixelSpacing?: PixelSpacing;
  readonly selectedAnnotationId: AnnotationId | null;
}
```

The library calls your providers on every relevant change — annotation added/edited/deleted, selection changed, drag tick — and reconciles the result into the DOM and the Fabric canvas. Providers must be deterministic and side-effect-free; nothing they return is persisted.

### Three render targets

A `Decoration` is a discriminated union:

- **`TextDecoration`** renders as an absolutely-positioned `<div>` in a host layer over the Fabric canvas. Text stays upright, crisp, and constant screen-size at any zoom / rotation / flip — there is no counter-transform math because the host layer is in screen-space, not image-space. Position is `imageToScreen(anchor) + offset` recomputed on every frame.
- **`LineDecoration`** renders as a non-interactive Fabric `Line` on the overlay canvas, in image-space. It follows pan / zoom / rotate / flip via the existing viewport transform at zero per-frame cost. Stroke width is `strokeUniform` so dashed patterns look the same at all zooms.
- **`DomDecoration`** renders an arbitrary component tree from _your_ UI framework — buttons, inputs, popovers, charts — into a positioned host element via the framework's native portal. Unlike `TextDecoration` (which the library renders for you as a styled `<div>`), a `DomDecoration` hands rendering back to you through the `renderDomDecoration` prop, so the tree lives inside your app's component context. See [DOM decorations](#dom-decorations) below.

You don't choose the render target by hand — the `type` field (`'text'` / `'line'` / `'dom'`) does it for you.

### Composition order

`decorationProviders` is an ordered array. The library composes providers left-to-right and concatenates their outputs. Order matters in two ways:

- **Paint order on the Fabric canvas** — later providers' line decorations are added later, so they paint on top.
- **DOM order in the text layer** — later text decorations are appended later. Within a stacking tie, `zIndex` on `TextDecorationStyle` breaks it.

## Quick start

Drop a single built-in provider on `<Annotator>` to render each annotation's `label` field at its centroid:

```tsx

<Annotator images={images} contexts={contexts} decorationProviders={[createLabelProvider()]} />;
```

To also display a circle's area and radius next to each circle:

```tsx

<Annotator
  images={images}
  contexts={contexts}
  decorationProviders={[
    createLabelProvider(),
    createMeasurementProvider({ area: true, radius: true }),
  ]}
/>;
```

You can see all three built-in providers wired up live on the [Interactive Demo](/osdlabel/demo/) page.

## Built-in providers

### createLabelProvider

Renders each annotation's `label` field as a text decoration. Annotations without a label are skipped.

```tsx

const labels = createLabelProvider({
  // Optional style applied to every label.
  style: { color: '#fff', background: 'rgba(0,0,0,0.6)' },
  // Optional custom text extractor; default reads `annotation.label`.
  extract: (annotation) => annotation.label?.toUpperCase(),
});
```

| Option    | Type                                  | Default          | Description                                                      |
| --------- | ------------------------------------- | ---------------- | ---------------------------------------------------------------- |
| `style`   | `TextDecorationStyle`                 | library defaults | Style applied to every emitted label.                            |
| `extract` | `(annotation) => string \| undefined` | `(a) => a.label` | Custom text extractor. Return `undefined` to skip an annotation. |

Labels are anchored at the annotation's geometric centroid with `placement: 'center'`.

### createMeasurementProvider

Renders one text label per annotation containing the requested metrics, formatted with `pixelSpacing` when available. Each flag toggles which geometry types contribute:

| Flag        | Applies to                 | Output unit                                 |
| ----------- | -------------------------- | ------------------------------------------- |
| `area`      | rectangle, circle, polygon | `px²` or `<unit>²` if `pixelSpacing` is set |
| `perimeter` | rectangle, circle, polygon | `px` or `<unit>`                            |
| `length`    | line, polyline             | `px` or `<unit>`                            |
| `radius`    | circle                     | `px` or `<unit>`                            |

```tsx

const measurements = createMeasurementProvider({
  area: true,
  perimeter: true,
  radius: true,
  // Optional: format options forwarded to formatMeasurement.
  format: { precision: 1 },
  // Optional: full control over each rendered line.
  formatLine: (label, m) => `${label} = ${m.value.toFixed(2)} ${m.unit}`,
  style: { fontSize: 11 },
});
```

A measurement label is anchored at the annotation's centroid by default. See the [Measurements guide](/osdlabel/guides/measurements/) for how to render values in mm / µm / other physical units.

### createDistanceProvider

Emits a dashed connector line and a midpoint distance label for each caller-supplied pair of annotations. The library does not invent pairing semantics — you supply a `pair: (annotations) => AnnotationPair[]` function and the provider produces one line + one label per pair.

```tsx

const distances = createDistanceProvider({
  // Pair every two consecutive point annotations.
  pair: (annotations) => {
    const points = annotations.filter((a) => a.geometry.type === 'point');
    const pairs = [];
    for (let i = 0; i < points.length - 1; i += 2) {
      pairs.push({ a: points[i]!, b: points[i + 1]! });
    }
    return pairs;
  },
  dashed: true, // default
  lineStyle: { stroke: '#ffd700', strokeWidth: 1.5 },
  textStyle: { background: 'rgba(0,0,0,0.7)' },
  // Optional formatter; the second arg is the library's default formatter,
  // so you can prefix without re-implementing precision/unit handling.
  formatLine: (m, defaultFormatter) => `d = ${defaultFormatter(m)}`,
});
```

| Option       | Type                                | Default               | Description                                            |
| ------------ | ----------------------------------- | --------------------- | ------------------------------------------------------ |
| `pair`       | `(annotations) => AnnotationPair[]` | (required)            | Produces the pairs to connect.                         |
| `dashed`     | `boolean`                           | `true`                | Whether the connector is dashed.                       |
| `lineStyle`  | `LineDecorationStyle`               | library defaults      | Stroke / width / opacity for the connector.            |
| `textStyle`  | `TextDecorationStyle`               | library defaults      | Style for the midpoint distance label.                 |
| `format`     | `FormatMeasurementOptions`          | `{ precision: 2 }`    | Forwarded to `formatMeasurement` for the default text. |
| `formatLine` | `(m, defaultFormatter) => string`   | `defaultFormatter(m)` | Wrap or replace the default text.                      |

Distances are computed between each annotation's geometric centroid and rendered via [`distance`](/osdlabel/api/reference/osdlabel/geometry/functions/distance/), so they respect `pixelSpacing` automatically.

## Composing providers

Most consumers compose providers with the `decorationProviders` array — the library treats it as ordered left-to-right:

```tsx
<Annotator
  decorationProviders={[
    createLabelProvider(),
    createMeasurementProvider({ area: true, perimeter: true }),
    createDistanceProvider({ pair: pairConsecutivePoints }),
  ]}
/>
```

For custom shells that bypass `<Annotator>` (e.g. integrations into a non-standard host), use `composeProviders` to fold an array into a single provider you can pass to `enableLiveDecorationUpdates` or invoke directly:

```ts

const all = composeProviders([labels, measurements, distances]);
const decorations = all(ctx);
```

## Selection emphasis

When a scene has many overlapping labels, the user's currently-selected annotation can be hard to read. `withSelectionEmphasis` wraps any provider and merges style overrides onto decorations whose `relatedAnnotationIds` includes the current `selectedAnnotationId`:

```tsx

const emphasized = withSelectionEmphasis(createMeasurementProvider({ area: true, radius: true }), {
  selectedTextStyle: {
    zIndex: 10,
    background: 'rgba(33, 150, 243, 0.9)',
    color: '#fff',
  },
  selectedLineStyle: { stroke: '#2196f3', strokeWidth: 3 },
});
```

Wrap each provider you want emphasized — the wrapper is cheap, identity-preserving (decorations not related to the selection keep their original reference), and falls back to the base output when no annotation is selected.

This is deliberately a small, deterministic mechanism — a CSS `z-index` lift plus style merge — instead of expensive layout-based collision avoidance. For very dense scenes where this isn't enough, write your own provider that filters or repositions labels by priority.

## Physical units

If your image carries calibration metadata (DICOM `PixelSpacing`, microscopy scale, satellite GSD), the measurement providers can render mm, µm, or whatever physical unit you set:

```tsx
const images = [
  {
    id: createImageId('ct-slice-42'),
    tileSource: '...',
    pixelSpacing: { x: 0.488, y: 0.488, unit: 'mm' }, // DICOM-style
  },
];

<Annotator
  images={images}
  contexts={contexts}
  defaultPixelSpacing={{ x: 1, y: 1, unit: 'px' }} // fallback for uncalibrated images
  decorationProviders={[createMeasurementProvider({ area: true, perimeter: true, length: true })]}
/>;
```

The full unit story — anisotropic spacing (x ≠ y), `SpacingAxis`, custom formatting, DICOM patterns — lives in the [Measurements guide](/osdlabel/guides/measurements/).

## Writing a custom provider

The provider signature is:

```ts
type DecorationProvider<E extends object = Record<never, never>> = (
  ctx: DecorationContext<E>,
) => readonly Decoration[];
```

You return an array of `TextDecoration`, `LineDecoration`, and / or `DomDecoration` values. Three rules:

1. **Be pure.** No `setState`, no DOM, no network. The library may call your provider many times per second during a drag.
2. **Use stable IDs.** Return the same `Decoration.id` across recomputations for the same logical decoration (e.g. `` `bbox:${ann.id}` ``). The renderer diffs by id — stable ids let it update DOM/Fabric in place instead of recreating nodes.
3. **Set `relatedAnnotationIds`.** This drives lifecycle (so decorations are cleaned up when their annotations are deleted) and powers `withSelectionEmphasis`. For per-annotation decorations, it's `[ann.id]`; for relational decorations it's the participating annotation ids.

The decoration package also re-exports the pure geometry utilities of `@osdlabel/geometry`, which you can use to build anchors and derived values: [`area`](/osdlabel/api/reference/osdlabel/geometry/functions/area/), [`perimeter`](/osdlabel/api/reference/osdlabel/geometry/functions/perimeter/), [`length`](/osdlabel/api/reference/osdlabel/geometry/functions/length/), [`radius`](/osdlabel/api/reference/osdlabel/geometry/functions/radius/), [`distance`](/osdlabel/api/reference/osdlabel/geometry/functions/distance/), [`centroid`](/osdlabel/api/reference/osdlabel/geometry/functions/centroid/), [`midpoint`](/osdlabel/api/reference/osdlabel/geometry/functions/midpoint/), [`boundingBox`](/osdlabel/api/reference/osdlabel/geometry/functions/boundingbox/).

### Typing providers with extension fields

`DecorationProvider<E>` is generic over your annotation's extension fields `E`, and so are the built-in factories:

```ts
function createLabelProvider<E extends object = Record<never, never>>(): DecorationProvider<E>;
function createMeasurementProvider<
  E extends object = Record<never, never>,
>(): DecorationProvider<E>;
function createDistanceProvider<E extends object = Record<never, never>>(): DecorationProvider<E>;
```

`E` **defaults to `Record<never, never>`** (no extension fields — the annotation is exactly `BaseAnnotation`). That default is fine when a callback only touches built-in `Annotation` fields, but it will not infer your custom fields for you. **Pass the generic explicitly** whenever you read an extension field (e.g. `contextId`, or your own metadata) inside a callback, or when you assign into a `DecorationProvider<MyFields>[]`:

```ts
interface MyFields {
  readonly contextId: AnnotationContextId;
  readonly priority: number;
}

// ✅ pass <MyFields> so `pair` sees the extra fields
const distances = createDistanceProvider<MyFields>({
  pair: (annotations) =>
    annotations
      .filter((a) => a.priority > 0) // typed, no `String(...)` cast needed
      .map((a, i, arr) => ({ a, b: arr[(i + 1) % arr.length]! })),
});
```

Comparing a **branded id** (e.g. `contextId: AnnotationContextId`) against a plain string narrows cleanly with `String(...)`: `String(ann.contextId) === 'tumor'`. Prefer comparing branded-to-branded (`ann.contextId === createAnnotationContextId('tumor')`) where you have the factory in scope.

### Example: bounding-box dimensions

Render `W × H` at the top-right corner of each rectangle / polygon:

```ts

export const bboxDimensions: DecorationProvider = ({ annotations }) => {
  const out: TextDecoration[] = [];
  for (const ann of annotations) {
    if (ann.geometry.type !== 'rectangle' && ann.geometry.type !== 'polygon') {
      continue;
    }
    const { min, max } = boundingBox(ann.geometry);
    out.push({
      id: `bbox:${ann.id}`,
      type: 'text',
      relatedAnnotationIds: [ann.id],
      text: `${Math.round(max.x - min.x)} × ${Math.round(max.y - min.y)}`,
      anchor: { x: max.x, y: min.y },
      offset: { x: 4, y: -4 },
      placement: 'left',
      style: { fontSize: 10, background: 'rgba(0,0,0,0.6)' },
    });
  }
  return out;
};
```

### Example: connectors between rectangle centroids

Draw a dashed line from each rectangle's centroid to the next, in document order:

```ts

export const rectanglePath: DecorationProvider = ({ annotations }) => {
  const rects = annotations.filter((a) => a.geometry.type === 'rectangle');
  const out: LineDecoration[] = [];
  for (let i = 0; i < rects.length - 1; i++) {
    const a = rects[i]!;
    const b = rects[i + 1]!;
    out.push({
      id: `rect-path:${a.id}-${b.id}`,
      type: 'line',
      relatedAnnotationIds: [a.id, b.id],
      start: centroid(a.geometry),
      end: centroid(b.geometry),
      dashed: true,
      style: { stroke: '#888', strokeWidth: 1, opacity: 0.7 },
    });
  }
  return out;
};
```

## TextDecoration anatomy

| Field                  | Type                       | Notes                                                                                                                     |
| ---------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `id`                   | `string`                   | Stable across recomputations.                                                                                             |
| `type`                 | `'text'`                   | Discriminator.                                                                                                            |
| `text`                 | `string`                   | Newlines (`\n`) are honored (`white-space: pre`).                                                                         |
| `anchor`               | `Point`                    | Coordinates in the space named by `anchorSpace` (image-space by default).                                                 |
| `anchorSpace`          | `DecorationAnchorSpace`    | `'image'` (default) or `'cell'`. See [Cell-anchored readouts](#cell-anchored-readouts-hud) below.                         |
| `offset`               | `{ x: number; y: number }` | **Screen-space pixels** added to the anchor's screen position.                                                            |
| `placement`            | `TextPlacement`            | How the element sits relative to its anchor: `'top-left'` (default), `'center'`, `'top-right'`, etc. — nine values total. |
| `style`                | `TextDecorationStyle`      | See style fields below.                                                                                                   |
| `relatedAnnotationIds` | `readonly AnnotationId[]`  | Drives lifecycle and selection emphasis.                                                                                  |

**`offset` vs. `placement`:** placement is the _semantic_ anchor (where on the element's box the anchor point lands); offset is a pixel-precise _nudge_ applied after that. Use `placement: 'center'` to drop a label in the middle of a shape; use `offset: { x: 8, y: 0 }` to push a label 8 px right of its anchor.

**Style fields:** `color`, `fontSize` (in CSS px — text never shrinks with zoom), `fontFamily`, `fontWeight`, `background`, `padding`, `borderRadius`, `className` (escape hatch for fully-custom CSS), `zIndex` (breaks stacking ties within the text layer).

## LineDecoration anatomy

| Field                  | Type                      | Notes                                                                    |
| ---------------------- | ------------------------- | ------------------------------------------------------------------------ |
| `id`                   | `string`                  | Stable across recomputations.                                            |
| `type`                 | `'line'`                  | Discriminator.                                                           |
| `start`, `end`         | `Point`                   | **Image-space**. The line pans / zooms / rotates / flips with the image. |
| `dashed`               | `boolean`                 | Fixed screen-space dash pattern; identical at all zooms.                 |
| `style`                | `LineDecorationStyle`     | `stroke`, `strokeWidth` (screen-px, `strokeUniform`), `opacity`.         |
| `relatedAnnotationIds` | `readonly AnnotationId[]` | Drives lifecycle and selection emphasis.                                 |

A `LineDecoration` is rendered as a non-interactive Fabric `Line` on the overlay canvas. If you want users to be able to select / move / edit the line, draw a line **annotation** instead (annotations are state and serialize; decorations don't).

## DOM decorations

`TextDecoration` is great for plain labels, but sometimes you need a **rich, interactive overlay** anchored to an annotation — a delete button, an inline editor, a status badge, a small chart, a link into your app's routing. That's what `DomDecoration` is for: the library positions an empty host `<div>` over the image (tracking pan / zoom / rotate / flip every frame), and _your_ framework renders into it through a **portal**, so the rendered tree shares your app's context, theme, and event handlers.

### The flow

1. A provider returns a `Decoration` with `type: 'dom'`, an image-space `anchor`, and a framework-agnostic `content: unknown` payload (treated as stable configuration / identity).
2. The library creates and positions the host element and emits an entry `{ id, element, decoration }`.
3. You pass a `renderDomDecoration` render-prop to `<Annotator>` (or `<AnnotatorProvider>`); the framework portals its return value into the host element, keyed by the decoration `id`.

`content` is _configuration_, not per-frame data. Dynamic values (a live count, a selection flag) should flow through your app's own reactivity inside the rendered component, not through `content` changing every frame — keeping `content` stable lets the renderer reuse DOM in place.

### Provider side (framework-agnostic)

```ts

// Typed with the imageId extension field so the payload can carry it
// (see "Typing providers with extension fields" above).
export const deleteButtons: DecorationProvider<{ imageId: ImageId }> = ({ annotations }) => {
  const out: DomDecoration[] = [];
  for (const ann of annotations) {
    const { min, max } = boundingBox(ann.geometry);
    out.push({
      id: `delete-btn:${ann.id}`,
      type: 'dom',
      relatedAnnotationIds: [ann.id],
      anchor: { x: max.x, y: min.y }, // top-right corner, image-space
      offset: { x: 4, y: -4 }, // screen-space nudge
      placement: 'left',
      content: { annotationId: ann.id, imageId: ann.imageId }, // stable config the render-prop reads
      style: { pointerEvents: 'auto', zIndex: 20 },
    });
  }
  return out;
};
```

### Render side

The render-prop receives the full `DomDecoration` (read your payload off `decoration.content`) and returns a framework node.

The render-prop runs inside the annotator's component tree, so the rendered component can call `useAnnotator()` to reach state and actions.

**React** — returns a `ReactNode`, portalled via `createPortal`:

```tsx

function DeleteButton({ content }: { content: unknown }) {
  const { actions } = useAnnotator();
  const { annotationId, imageId } = content as { annotationId: AnnotationId; imageId: ImageId };
  return (
    <button className="anno-delete" onClick={() => actions.deleteAnnotation(annotationId, imageId)}>
      ✕
    </button>
  );
}

<Annotator
  images={images}
  contexts={contexts}
  decorationProviders={[deleteButtons]}
  renderDomDecoration={(decoration) => <DeleteButton content={decoration.content} />}
/>;
```

**Solid** — returns a `JSX.Element`, portalled via `<Portal>`:

```tsx

function DeleteButton(props: { content: unknown }) {
  const { actions } = useAnnotator();
  const { annotationId, imageId } = props.content as {
    annotationId: AnnotationId;
    imageId: ImageId;
  };
  return (
    <button class="anno-delete" onClick={() => actions.deleteAnnotation(annotationId, imageId)}>
      ✕
    </button>
  );
}

<Annotator
  images={images}
  contexts={contexts}
  decorationProviders={[deleteButtons]}
  renderDomDecoration={(decoration) => <DeleteButton content={decoration.content} />}
/>;
```

If you emit `type: 'dom'` decorations but **don't** pass `renderDomDecoration`, the host elements are positioned but stay empty — the library never guesses how to render your `content`.

### DomDecoration anatomy

| Field                  | Type                       | Notes                                                                                             |
| ---------------------- | -------------------------- | ------------------------------------------------------------------------------------------------- |
| `id`                   | `string`                   | Stable across recomputations; also the portal key.                                                |
| `type`                 | `'dom'`                    | Discriminator.                                                                                    |
| `anchor`               | `Point`                    | Coordinates in the space named by `anchorSpace` (image-space by default).                         |
| `anchorSpace`          | `DecorationAnchorSpace`    | `'image'` (default) or `'cell'`. See [Cell-anchored readouts](#cell-anchored-readouts-hud) below. |
| `offset`               | `{ x: number; y: number }` | **Screen-space pixels** added to the anchor's screen position.                                    |
| `placement`            | `TextPlacement`            | How the host sits relative to its anchor (`'top-left'` default, `'center'`, …).                   |
| `content`              | `unknown`                  | Stable config the render-prop interprets. Not per-frame data.                                     |
| `style`                | `DomDecorationStyle`       | See below.                                                                                        |
| `relatedAnnotationIds` | `readonly AnnotationId[]`  | Drives lifecycle and selection emphasis.                                                          |

**`DomDecorationStyle` fields:** `className`, `zIndex`, `width` / `height` (fixed screen-px, otherwise sizes to content), and `pointerEvents` — defaults to `'auto'` so content is interactive; set `'none'` for purely-visual overlays that should let clicks fall through to the canvas.

## Cell-anchored readouts (HUD)

`TextDecoration` and `DomDecoration` both accept an optional `anchorSpace`:

```ts
/** Coordinate space a text/DOM decoration's `anchor` is expressed in. */
type DecorationAnchorSpace = 'image' | 'cell';
```

By default (`'image'`, or `anchorSpace` omitted) `anchor` is an image-pixel coordinate, projected through the viewport on every frame — the decoration pans, zooms, rotates, and flips with the image, same as every example so far.

`anchorSpace: 'cell'` switches `anchor` to a **fraction of the cell's own size**: `{ x: 0, y: 0 }` is the cell's top-left corner, `{ x: 1, y: 1 }` its bottom-right, `{ x: 1, y: 0 }` its top-right, and so on. A cell-space anchor is fixed in the cell's viewport — it is untouched by pan, zoom, rotate, or flip, which makes it the right tool for a heads-up readout that should always sit in, say, the top-right corner of the view regardless of what the user does to the image underneath. `offset` (still screen-px) and `placement` apply identically in both spaces, so the same corner-alignment vocabulary you already use for image-anchored labels works here too.

`placement` has three additional corner values beyond the six above, so the full set is now nine: `'top-left'` (default), `'top-right'`, `'bottom-left'`, `'bottom-right'`, `'center'`, `'top'`, `'bottom'`, `'left'`, `'right'`. The semantics are the same "which point of the element's own box lands on the anchor" rule — `'top-right'` pins the element's top-right corner to the anchor, `'bottom-left'` its bottom-left corner, `'bottom-right'` its bottom-right corner.

Stacking multiple HUD readouts is the consumer's job, not the library's — there is no automatic HUD layout manager. Emit either one text decoration with `\n`-separated lines, or one `DomDecoration` that lays out several readouts itself. This keeps the renderer's per-frame work at a single position write instead of a collision-avoiding layout pass over an unbounded number of items.

### Example: a ratio readout pinned to the corner

A provider that, once at least two lines are drawn, renders the ratio of their lengths pinned to the cell's top-right corner:

```ts

// `measureLength` converts per axis, so on a calibrated, anisotropic image the
// ratio agrees with the lines' own measurement labels. Without spacing it is
// the plain pixel length.
export const lineRatioHudProvider: DecorationProvider = ({ annotations, pixelSpacing }) => {
  const lines = annotations.filter(
    (a) => a.geometry.type === 'line' || a.geometry.type === 'polyline',
  );
  if (lines.length < 2) {
    return [];
  }
  const [first, second] = lines;
  const l1 = measureLength(first!.geometry, pixelSpacing).value;
  const l2 = measureLength(second!.geometry, pixelSpacing).value;
  if (l1 === 0 || l2 === 0) {
    return []; // a degenerate line would otherwise print Infinity / NaN
  }

  const decoration: TextDecoration = {
    id: 'hud:ratio',
    type: 'text',
    anchorSpace: 'cell',
    anchor: { x: 1, y: 0 },
    placement: 'top-right',
    offset: { x: -8, y: 8 },
    text: `L1/L2 ratio: ${(l1 / l2).toFixed(2)}\nL2/L1 ratio: ${(l2 / l1).toFixed(2)}`,
    relatedAnnotationIds: [first!.id, second!.id],
  };
  return [decoration];
};
```

Because the anchor is `{ x: 1, y: 0 }` in `'cell'` space with `placement: 'top-right'`, the readout's top-right corner sits 8px in from the cell's own top-right corner, no matter how the user has panned, zoomed, rotated, or flipped the image underneath — only editing the annotations (or resizing the cell) moves it. Live drag updates work exactly as for image-anchored decorations: while the user moves, scales, rotates or shears `first` or `second`, `enableLiveDecorationUpdates` re-runs this provider against the live geometry every animation frame, so the ratio text updates mid-drag and the readout stays HUD-fixed throughout. Vertex (endpoint) edits are committed on release, so for those the readout updates when the drag ends.

## Live updates during drag

When the user moves, scales, rotates or shears an annotation (**Shift** with a side handle shears a line, polyline or polygon), providers are re-run against the live Fabric geometry on every frame (throttled to `requestAnimationFrame`, capped at 60 fps). Labels and connector lines track the shape smoothly instead of snapping only on commit.

This wiring is handled automatically inside `Annotator` / `ViewerCell` — there's nothing you need to do.

For custom shells that bypass the built-in `ViewerCell`, [`enableLiveDecorationUpdates`](/osdlabel/api/reference/osdlabel/functions/enablelivedecorationupdates/) is the same helper the framework integrations use.

## Performance notes

- **Providers run on every relevant change** — annotation list mutations, selection changes, drag ticks. Keep them cheap; precompute O(n²) data outside the provider and memoize by annotation identity.
- **Stable IDs unlock in-place DOM and Fabric updates.** Diff-by-id is the renderer's only mechanism for reusing nodes; an unstable id (e.g. `Math.random()`) forces a recreate every frame.
- **Identity-preserving transforms.** When you wrap a provider (like `withSelectionEmphasis` does), preserve identity of unchanged items. The library uses a `findIndex` + lazy-copy pattern; if you write similar wrappers, follow the same shape so downstream memos don't bust unnecessarily.
- **`withSelectionEmphasis` beats parallel selected/unselected providers.** A wrapper has one allocation when needed; two providers compute their full output sets every frame.

## See also

- [Measurements](/osdlabel/guides/measurements/) — pixel-spacing calibration and physical-unit rendering
- [Decorations example](/osdlabel/examples/decorations/) — full wiring excerpted from the dev app
- [Coordinate Systems](/osdlabel/guides/coordinate-systems/) — refresher on image-space vs. screen-space
- [Components](/osdlabel/guides/components/) — `Annotator` / `AnnotatorProvider` prop reference
- [Interactive Demo](/osdlabel/demo/) — see all three built-in providers running live
- [`@osdlabel/decoration` API reference](/osdlabel/api/reference/osdlabel/decoration/readme/) — full TypeDoc for every symbol

---

# Measurements

When your images carry calibration metadata — DICOM `PixelSpacing`, microscopy scale bars, satellite ground-sample distance — the [decoration system](/osdlabel/guides/decorations/) can render measurements in physical units instead of pixels. This guide covers where to set calibration, how anisotropic spacing is handled, and the conversion / formatting functions you can call from custom providers.

Examples use `@osdlabel/solid`; the API is identical in `@osdlabel/react`.

## Overview

A `PixelSpacing` is a per-axis, unit-tagged conversion factor:

```ts
interface PixelSpacing {
  readonly x: number; // physical units per horizontal pixel
  readonly y: number; // physical units per vertical pixel
  readonly unit: string; // e.g. 'mm', 'µm', 'cm'
}
```

The built-in [`createMeasurementProvider`](/osdlabel/guides/decorations/#createmeasurementprovider) and [`createDistanceProvider`](/osdlabel/guides/decorations/#createdistanceprovider) automatically convert their outputs using whichever spacing applies to the current image; you only need to supply the spacing somewhere.

The result of a conversion is a `Measurement`:

```ts
interface Measurement {
  readonly value: number;
  readonly unit: string;
}
```

## Setting pixel spacing

### Per-image (preferred)

`ImageSource.pixelSpacing` is the source of truth for a single image. This is the right place to put data extracted from DICOM headers or other per-image calibration:

```ts

const images: ImageSource[] = [
  {
    id: createImageId('ct-slice-42'),
    tileSource: 'https://example.com/ct-slice-42.dzi',
    label: 'CT slice 42',
    pixelSpacing: { x: 0.488, y: 0.488, unit: 'mm' },
  },
  {
    id: createImageId('ct-slice-43'),
    tileSource: 'https://example.com/ct-slice-43.dzi',
    label: 'CT slice 43',
    pixelSpacing: { x: 0.488, y: 0.488, unit: 'mm' },
  },
];
```

### Annotator-level fallback

`defaultPixelSpacing` on `<Annotator>` (or `<AnnotatorProvider>`) covers images that don't specify their own. It's useful for homogeneous datasets where one calibration applies to everything, or for dev / demo setups:

```tsx
<Annotator
  images={images}
  contexts={contexts}
  defaultPixelSpacing={{ x: 0.5, y: 0.5, unit: 'mm' }}
  decorationProviders={[createMeasurementProvider({ area: true, perimeter: true })]}
/>
```

### Resolution order

For any given annotation on any given image, the spacing resolves like this:

1. `imageSource.pixelSpacing` if set on the image the annotation belongs to.
2. Otherwise, `defaultPixelSpacing` if passed to `<Annotator>`.
3. Otherwise, no conversion — measurements are reported in raw pixels with unit `'px'` (`'px²'` for area).

This means you can mix calibrated and uncalibrated images in the same grid without crashes; uncalibrated cells fall back to pixel units.

## Anisotropic spacing

Real-world images often have `x ≠ y` — anisotropic scans, oblique microscopy, satellite imagery with different along-track and cross-track resolution. `PixelSpacing` carries both axes explicitly, and the built-in providers use both:

- **Lengths, perimeters and distances** convert every segment per axis: a segment spanning `dx` × `dy` pixels measures `hypot(dx · x, dy · y)`. That is exact at any angle, so on a 0.1 × 0.2 mm/px image a horizontal 100 px line reads 10 mm and a vertical one 20 mm. This covers lines, polylines, polygon and rectangle perimeters (rotated ones included), and the distance provider's connector.
- **Areas** always use `x · y` — physically correct regardless of anisotropy.
- **Circles** are the one approximation. A circle drawn in pixels is physically an ellipse when `x ≠ y`, so its perimeter uses Ramanujan's ellipse formula (exact when `x = y`, within 1e-6 at a 1:5 spacing ratio) and its **radius** — which an ellipse does not have — uses the mean of the two factors.

If you compute derived values in a custom provider, such as a ratio between two measured lines, use the same [geometry-aware functions](#geometry-aware-conversion) so they agree with the labels beside them.

A scalar pixel length has lost its direction, so converting one with `toPhysicalLength` means choosing an axis. The `SpacingAxis` type makes that choice explicit:

```ts
type SpacingAxis = 'x' | 'y' | 'mean';
```

## Conversion functions

### Geometry-aware conversion

When you still have the points, prefer these: they convert each segment per axis, so they are exact on anisotropic images (circle perimeters excepted, as above). They are what the built-in providers use. Each returns a `Measurement`, in `px` if `spacing` is `undefined`.

- `measureDistance(a, b, spacing)` — between two image-pixel points.
- `measureLength(geometry, spacing)` — a line's length, a polyline's summed segments, a closed shape's perimeter, `0` for a point (mirrors `length`).
- `measurePerimeter(geometry, spacing)` — the closed perimeter of a rectangle, circle or polygon, `0` for open shapes (mirrors `perimeter`).

```ts

const spacing = { x: 0.1, y: 0.2, unit: 'mm' };

measureDistance({ x: 0, y: 0 }, { x: 100, y: 0 }, spacing); // { value: 10, unit: 'mm' }
measureDistance({ x: 0, y: 0 }, { x: 0, y: 100 }, spacing); // { value: 20, unit: 'mm' }
measureDistance({ x: 0, y: 0 }, { x: 30, y: 20 }, spacing); // { value: 5,  unit: 'mm' } — hypot(3, 4)

// In a provider: a ratio between two line annotations that agrees with their `L:` labels
const ratio =
  measureLength(first.geometry, spacing).value / measureLength(second.geometry, spacing).value;
```

### `toPhysicalLength(pixels, spacing, axis?)`

Converts a scalar pixel length. `axis` defaults to `'mean'`, which is exact only when `x = y`; for a segment on an anisotropic image use [`measureDistance`](#geometry-aware-conversion) instead. If `spacing` is `undefined`, returns `{ value: pixels, unit: 'px' }`.

```ts

const spacing = { x: 0.5, y: 0.4, unit: 'mm' };

toPhysicalLength(200, spacing); // { value: 90,  unit: 'mm' }   — mean of x and y
toPhysicalLength(200, spacing, 'x'); // { value: 100, unit: 'mm' }
toPhysicalLength(200, spacing, 'y'); // { value: 80,  unit: 'mm' }
toPhysicalLength(200, undefined); // { value: 200, unit: 'px' }
```

### `toPhysicalArea(pixelsSquared, spacing)`

Always uses `x · y`. If `spacing` is `undefined`, returns `{ value: pixelsSquared, unit: 'px²' }`.

```ts

const spacing = { x: 0.5, y: 0.4, unit: 'mm' };

toPhysicalArea(20000, spacing); // { value: 4000, unit: 'mm²' }   — 20000 · 0.5 · 0.4
toPhysicalArea(20000, undefined); // { value: 20000, unit: 'px²' }
```

## Formatting

`formatMeasurement` renders a `Measurement` to a string. Defaults are sensible (2 decimal places, single-space separator); both knobs are tunable:

```ts

formatMeasurement({ value: 12.34567, unit: 'mm' });
// '12.35 mm'

formatMeasurement({ value: 12.34567, unit: 'mm' }, { precision: 1 });
// '12.3 mm'

formatMeasurement({ value: 5, unit: 'px' }, { unitSeparator: '' });
// '5.00px'
```

Both built-in providers accept a `format` option that is forwarded to `formatMeasurement`, and a `formatLine` callback for full control. See [`createMeasurementProvider`](/osdlabel/guides/decorations/#createmeasurementprovider) and [`createDistanceProvider`](/osdlabel/guides/decorations/#createdistanceprovider) for the per-provider options.

## Worked example: end-to-end DICOM calibration

A complete setup for a CT-style image with isotropic 0.488 mm spacing, rendering area / perimeter / radius / length at 1-decimal precision:

```tsx

  Annotator,
  createAnnotationContextId,
  createImageId,
  createMeasurementProvider,
} from '@osdlabel/solid';

const images: ImageSource[] = [
  {
    id: createImageId('ct-slice-42'),
    tileSource: 'https://example.com/ct-slice-42.dzi',
    label: 'CT slice 42 (0.488 mm)',
    pixelSpacing: { x: 0.488, y: 0.488, unit: 'mm' },
  },
];

const contexts: AnnotationContext[] = [
  {
    id: createAnnotationContextId('findings'),
    label: 'Findings',
    tools: [{ type: 'circle' }, { type: 'rectangle' }, { type: 'polyline' }, { type: 'line' }],
  },
];

const measurements = createMeasurementProvider({
  area: true,
  perimeter: true,
  radius: true,
  length: true,
  format: { precision: 1 },
});

function App() {
  return (
    <div style={{ width: '100vw', height: '100vh' }}>
      <Annotator images={images} contexts={contexts} decorationProviders={[measurements]} />
    </div>
  );
}

render(() => <App />, document.getElementById('app')!);
```

A circle of radius 50 px drawn on this image renders as something like:

```
r: 24.4 mm
A: 1869.8 mm²
P: 153.3 mm
```

If you later open a second image that lacks `pixelSpacing`, decorations on that image fall back to `px` / `px²` without any code change.

## See also

- [Decorations](/osdlabel/guides/decorations/) — provider model, composition, selection emphasis
- [Decorations example](/osdlabel/examples/decorations/) — full wiring with measurements
- [`PixelSpacing` API reference](/osdlabel/api/reference/osdlabel/viewer-api/interfaces/pixelspacing/)
- [`@osdlabel/decoration` API reference](/osdlabel/api/reference/osdlabel/decoration/readme/) — full TypeDoc for `Measurement`, `SpacingAxis`, `measureDistance`, `measureLength`, `measurePerimeter`, `toPhysicalLength`, `toPhysicalArea`, `formatMeasurement`

---

# OSD-Fabric Integration

This guide explains the internals of how osdlabel synchronizes a Fabric.js annotation canvas with an OpenSeadragon (OSD) deep-zoom viewer. It covers the overlay architecture, affine matrix math, coordinate transforms, event routing, and the specific workarounds required for rotation and flip support.

## Architecture overview

OSD renders deep-zoom imagery on its own canvas. osdlabel creates a **second** canvas on top of it — managed by Fabric.js — for annotations. The two libraries know nothing about each other. The `FabricOverlay` class bridges them:

```
┌─────────────────────────────────────────┐
│  OSD Viewer Container (div)             │
│  ┌───────────────────────────────────┐  │
│  │  OSD Tile Canvas (managed by OSD) │  │
│  ├───────────────────────────────────┤  │
│  │  Fabric Canvas (managed by        │  │
│  │  FabricOverlay, absolutely        │  │
│  │  positioned over OSD canvas)      │  │
│  └───────────────────────────────────┘  │
│  ┌───────────────────────────────────┐  │
│  │  OSD MouseTracker (intercepts     │  │
│  │  pointer events, forwards to      │  │
│  │  Fabric or lets OSD handle them)  │  │
│  └───────────────────────────────────┘  │
└─────────────────────────────────────────┘
```

The Fabric canvas element has `pointer-events: none` in CSS. All pointer event routing is handled by an OSD `MouseTracker`, not by CSS hit-testing. This ensures clean control over which library processes each event.

### The image canvas

Every viewer cell uses OSD's **canvas drawer** (`drawer: 'canvas'`), set in `DEFAULT_VIEWER_OPTIONS` from `@osdlabel/osd-helper`, rather than the WebGL drawer OSD picks by itself:

- **Grids.** The WebGL drawer keeps a WebGL context open for every viewer, and a browser allows only so many on a page (16 in Chrome). Past that it drops the oldest, and the cell that owned it stays blank. The canvas drawer uses none.
- **Speed.** In the repository's benchmark on a whole-slide image, the WebGL drawer was about 40% slower per frame on integrated graphics, and only 5–12% faster on a discrete GPU.

`<Annotator>` and `<ViewerCell>` have no option to change it. If you create a viewer yourself, spread `DEFAULT_VIEWER_OPTIONS`, put your own values after it, and call `prepareViewer` once, before opening an image:

```ts
import { DEFAULT_VIEWER_OPTIONS, prepareViewer } from '@osdlabel/osd-helper';

const viewer = OpenSeadragon({ ...DEFAULT_VIEWER_OPTIONS, element });
prepareViewer(viewer);
```

`prepareViewer` corrects two things the canvas drawer gets wrong under annotations, described below: the size of a plain image, and a tiled image that loses its sides when rotated. Calling it twice is harmless. If you replace the drawer with `viewer.requestDrawer()`, call it again, because the size correction belongs to the drawer it was made on.

#### Alignment

By itself, the canvas drawer stretches every tile of a source without tile overlap by one CSS pixel in width and height, to hide the seams between tiles. What that means for annotations depends on the source:

- **One tile at every level**, such as a plain image: there are no seams, so `prepareViewer` turns the stretch off and the image lines up with its annotations as it did with WebGL.
- **Several tiles that overlap**, such as most DZIs: never stretched.
- **Several tiles without overlap**, such as most IIIF servers: still stretched, because the seams are real. Each tile starts in the right place and drifts to one CSS pixel out at its far edge. The next tile starts in the right place again, so the error does not add up across the image. It is one _screen_ pixel at any zoom, so it covers less of the image the further you zoom in. Stored annotations are not affected.

If you place several one-tile images edge to edge in one viewer, the stretch that would hide a seam between them is off too, so a hairline may show there.

#### Rotated tiled images

When an image is drawn from several tiles above 110% of full size, OSD composes them on a second canvas first and draws that one rotated. A rotated view needs it to be a square with the cell's diagonal as its side. OSD enlarges it on the first turn only, and a resize at 0° shrinks it back to the cell's size, so a later turn left up to half of the cell blank. `prepareViewer` enlarges it on every turn that needs it.

#### Check on a tablet

These follow from OSD's source and have not been tried on a device:

- Once the view has been rotated, the second canvas described above is a square with the cell's diagonal as its side. Turning the view back to 0° keeps it that size until the cell is next resized. iOS draws nothing on a canvas of more than 16,777,216 pixels, which such a square passes when the diagonal is over 4096 device pixels. A full-screen cell on a 13-inch iPad stays under it (about 3440); one on a large external display may not.
- OSD leaves that second canvas out on iOS because it can crash the browser there, but it recognizes iOS by `iPhone`, `iPad` or `iPod` in the user agent. Safari on an iPad normally identifies itself as a Mac, so the second canvas is probably in use on iPads.

If you support iPads, zoom into a tiled image, rotate it and pan for a while on a real one.

## The sync loop

When the user pans or zooms in OSD, the annotation canvas must move in lockstep. The `FabricOverlay` repaints on the events listed in `OSD_SYNC_EVENTS`:

| OSD Event          | When it fires                               |
| ------------------ | ------------------------------------------- |
| `animation`        | Every frame during a pan/zoom animation     |
| `animation-finish` | When an animation completes                 |
| `after-resize`     | After a container resize has settled bounds |
| `open`             | When a new image is loaded                  |
| `flip`             | When the horizontal flip is toggled         |
| `rotate`           | When the rotation changes                   |

On each event, `sync()` runs:

```ts
sync(): void {
  const vpt = computeViewportTransform(this._viewer);
  this._fabricCanvas.setViewportTransform(vpt);
  this._fabricCanvas.renderAll();
}
```

`sync()` uses **synchronous** `renderAll()`, not `requestRenderAll()`. This is critical because `sync()` runs inside OSD's own `requestAnimationFrame` callback. Using the async variant would defer the Fabric paint to the next frame, causing a visible 1-frame lag where the image has moved but annotations haven't.

### Why the resize path is split

`resize` is deliberately not in that list, even though it is the event that names the situation. OSD raises it from inside `viewport.resize()`, **before** that method calls `fitBounds`, and `doViewerResize` applies its follow-up `panTo` / `zoomTo` only after `viewport.resize()` returns. So when `resize` fires:

- `getContainerSize()` already reports the new size — the Fabric canvas must be re-measured here, and synchronously. Deferring `setDimensions` to a later tick would leave the canvas a frame at the old size, stretched against the new layout.
- the viewport's centre and zoom are still mid-update, so a paint here is immediately superseded.

`FabricOverlay._onResize` therefore measures without painting, and the paint happens on `after-resize`. Note that dropping the resize-path paint entirely and relying on `animation` would not work: `setDimensions` clears the backing store, so a resize tick whose springs did not move — and which therefore raises no `animation` — would leave the overlay blank.

### Device pixel ratio

Fabric reads `window.devicePixelRatio` exactly once, when its `config` module is evaluated, and `Canvas.setDimensions()` re-applies whatever was captured. OpenSeadragon re-reads its own `pixelDensityRatio` on window `resize` and force-resizes itself when it changed; Fabric has no equivalent. Left alone, a display-scale change leaves crisp OSD tiles under a soft annotation overlay.

The overlay resyncs Fabric's ratio immediately before every `setDimensions`, and watches for changes with a re-arming `(resolution: Ndppx)` media query — a `resize` listener would miss the case that matters, since dragging a window between a Retina and a non-Retina display changes the ratio without changing the container's CSS size.

## The affine viewportTransform

Fabric's `viewportTransform` is a 6-element array representing a 2D affine transformation matrix:

```
[a, b, c, d, tx, ty]
```

This encodes the matrix:

```
┌         ┐   ┌       ┐   ┌    ┐
│ screenX │   │ a   c │   │ ix │   ┌ tx ┐
│         │ = │       │ × │    │ + │    │
│ screenY │   │ b   d │   │ iy │   └ ty ┘
└         ┘   └       ┘   └    ┘
```

Where `(ix, iy)` is a point in image-space (pixels) and `(screenX, screenY)` is where it appears on screen (CSS pixels). The matrix encodes scale, rotation, and translation all at once.

### Computing the matrix: 3-point sampling

Rather than manually computing scale, rotation, and translation from OSD's internal state, `computeViewportTransform` uses **3-point sampling**. It maps three known image-space points through OSD's coordinate API and derives the full matrix from the results:

```ts
const origin = new OpenSeadragon.Point(0, 0); // image origin
const unitX = new OpenSeadragon.Point(1, 0); // 1 pixel right
const unitY = new OpenSeadragon.Point(0, 1); // 1 pixel down

const screenOrigin = viewer.viewport.imageToViewerElementCoordinates(origin);
const screenUnitX = viewer.viewport.imageToViewerElementCoordinates(unitX);
const screenUnitY = viewer.viewport.imageToViewerElementCoordinates(unitY);
```

The matrix elements are the vectors from the origin to each unit point:

```ts
a = screenUnitX.x - screenOrigin.x; // how much screenX changes per image pixel right
b = screenUnitX.y - screenOrigin.y; // how much screenY changes per image pixel right
c = screenUnitY.x - screenOrigin.x; // how much screenX changes per image pixel down
d = screenUnitY.y - screenOrigin.y; // how much screenY changes per image pixel down
tx = screenOrigin.x; // screen X of image origin
ty = screenOrigin.y; // screen Y of image origin
```

**Why 3 points instead of 2?** With only 2 points (origin + unitX), you can derive `a`, `b`, and `tx`/`ty`, but `c` and `d` must be inferred by assuming a 90° rotation relationship (`c = -b`, `d = a`). This assumption holds for pure rotation+scale but would break if OSD ever introduced skew or non-uniform scaling. The 3-point approach is robust against any affine transform OSD might produce.

### What the matrix looks like in practice

**Zoom only (scale=2, no rotation):**

```
[2, 0, 0, 2, tx, ty]
```

Moving 1 image pixel right → 2 screen pixels right. No skew.

**90° rotation at scale=1:**

```
[0, 1, -1, 0, tx, ty]
```

Moving 1 image pixel right → 1 screen pixel down. Moving 1 image pixel down → 1 screen pixel left.

**45° rotation at scale=2:**

```
[√2·2, √2·2, -√2·2, √2·2, tx, ty] ≈ [1.41, 1.41, -1.41, 1.41, tx, ty]
```

## How OSD handles rotation

OSD's `viewport.setRotation(degrees)` rotates the entire viewport. The rotation is handled inside the coordinate conversion pipeline:

1. `imageToViewerElementCoordinates(point)` converts image pixels → OSD viewport coordinates → viewer element coordinates
2. Inside `_pixelFromPoint()`, OSD applies rotation around the viewport center using the standard 2D rotation formula

This means the screen positions returned by `imageToViewerElementCoordinates` already account for rotation. The 3-point sampling captures this naturally — no special rotation handling is needed in `computeViewportTransform`.

**Important:** `setRotation(degrees)` uses a spring animation by default. When applying a view transform programmatically, pass `immediately=true` to snap instantly:

```ts
viewport.setRotation(rotation, true);
```

Without this, the rotation interpolates over several frames. If `sync()` runs before the animation completes, it computes a matrix for an intermediate rotation angle, causing a brief desync.

## How OSD handles flip — and why it's special

OSD's flip is fundamentally different from rotation. `viewport.setFlip(true)` sets an internal flag, but **`imageToViewerElementCoordinates` does NOT apply the flip.** The flip is implemented entirely in OSD's tile rendering pipeline:

```
OSD Drawer:
  context.save()
  context.scale(-1, 1)         // mirror the canvas horizontally
  context.translate(-canvasWidth, 0)
  // ... draw tiles ...
  context.restore()
```

This means the tiles appear flipped on screen, but `imageToViewerElementCoordinates` still returns the **unflipped** position. The 3-point sampling would produce a matrix that doesn't account for flip.

### Composing flip into the matrix

`computeViewportTransform` reads OSD's flip state and manually composes a horizontal mirror:

```ts
if (viewport.getFlip()) {
  const W = viewer.viewport.getContainerSize().x;
  return [-a, b, -c, d, W - tx, ty];
}
```

The math: a horizontal flip mirrors the X coordinate around the container center. For a point at screen position `x`, the flipped position is `W - x`. Substituting the affine formula:

```
Unflipped:  screenX = a·ix + c·iy + tx
Flipped:    screenX = W - (a·ix + c·iy + tx)
          = -a·ix + -c·iy + (W - tx)
```

So the flipped matrix is `[-a, b, -c, d, W-tx, ty]` — negate `a` and `c`, and replace `tx` with `W - tx`. The Y components (`b`, `d`, `ty`) are unchanged.

### Vertical flip

OSD only has horizontal flip (`setFlip`). Vertical flip is achieved by combining horizontal flip with a 180° rotation:

```ts
// In applyViewTransform (receives CellTransform):
const isFlipped = transform.flippedH !== transform.flippedV; // XOR
if (transform.flippedV) {
  rotation = (rotation + 180) % 360;
}
viewport.setFlip(isFlipped);
viewport.setRotation(rotation, true);
```

A 180° rotation inverts both axes. Combined with a horizontal flip (which inverts X), the net effect is inverting only Y — a vertical flip.

## The getZoom() override

Fabric.js internally calls `canvas.getZoom()` in several places, most critically in `_getCacheCanvasDimensions()` which sizes the per-object cache canvases used for rendering. The default implementation is:

```ts
// Fabric's default:
getZoom() {
  return this.viewportTransform[0];  // element 'a'
}
```

This is correct when the viewportTransform is a simple scale+translate matrix (`[scale, 0, 0, scale, tx, ty]`), where `a = scale`. But with rotation:

```
a = cos(θ) × scale
```

| Rotation | a             | Problem                                        |
| -------- | ------------- | ---------------------------------------------- |
| 0°       | 1 × scale     | Correct                                        |
| 45°      | 0.707 × scale | Too small — objects render undersized          |
| 90°      | 0 × scale = 0 | Cache dimensions = 0 — objects invisible       |
| 180°     | -1 × scale    | Negative cache dimensions — clipping artifacts |

The fix overrides `getZoom()` to compute the actual scale as the magnitude of the first column vector of the matrix:

```ts
this._fabricCanvas.getZoom = () => {
  const vpt = this._fabricCanvas.viewportTransform;
  return Math.sqrt(vpt[0] * vpt[0] + vpt[1] * vpt[1]); // √(a² + b²)
};
```

This is the Euclidean length of the vector `(a, b)`, which equals `scale` regardless of rotation angle. It equals `|cos²(θ)·scale² + sin²(θ)·scale²| = scale`.

The library's own shapes are no longer cached (see [Object caching](#object-caching)), but the override is still needed: some translucent shapes and any objects a host adds are, and the drawing previews, the vertex markers and the brush's ring size themselves by `canvas.getZoom()`.

## Object caching

Fabric draws every object into a canvas of its own by default (`objectCaching: true`) and copies that canvas to the screen. The library turns this off for the shapes it draws: rectangles, circles, lines, points, polylines and polygons are painted straight onto the overlay's canvas on every frame.

The cache does not suit an overlay that moves with the image. A copy is only valid for one exact zoom, so while zooming Fabric redraws every object's cache on every frame, including objects outside the view. Panning redraws them all on some frames too: `computeViewportTransform` derives the scale from OSD's screen coordinates, so it changes in its last bits as the image moves, and Fabric compares it exactly. On the other frames each object still costs a copy of a canvas at least 256 pixels a side, which for an ordinary shape is more work than drawing it.

Median frame times, in ms:

| Case                                               | Cached | Uncached |
| -------------------------------------------------- | ------ | -------- |
| Pan an image with 500 shapes                       | 64     | 20       |
| Zoom an image with 500 shapes                      | 95     | 16       |
| Pan 100 polygons of 20 points, no cache redrawn    | 37     | 9        |
| Drag a selection of 200 rectangles                 | 76     | 13       |
| Pan 200 polygons of 2,000 points, no cache redrawn | 70     | 84       |
| Pan the same, each polygon about twice as large    | 68     | 135      |
| Zoom 200 polygons of 2,000 points                  | 169    | 86       |

The first two rows include drawing the image; the others are the overlay alone. All come from Chrome rendering in software, so only the comparison is meaningful, and a GPU may move it. `apps/bench-drawer` repeats it on real hardware with `--annotations`, `--polygon-points` and `--object-caching on,off`.

**Very detailed outlines are the known cost.** Drawing a shape takes longer the more points it has, and copying it does not. A pan that redraws no cache becomes slower uncached somewhere between 500 and 2,000 points per shape, sooner for larger shapes. Zooming was faster uncached in every case measured. If you import traced outlines, simplify them to the detail you need.

Shapes also stay sharp where a cached one would be blurred: Fabric caps a cache at 2 megapixels. While a handle scales a shape, its stroke is drawn at its true width; the cached copy used to be stretched, stroke included, until the handle was released. The sharp corners of a polygon, which a cache can cut off, are drawn whole.

The cache stays on where a shape would look different without it:

- an `opacity` below 1 over two or more of a fill, a stroke and a `backgroundColor`, which would otherwise show through one another;
- a shadow;
- a `globalCompositeOperation` other than `source-over`.

Use a translucent `fillOpacity` with `opacity: 1` rather than a translucent `opacity` where you can; it is also the cheaper of the two.

**Code that creates a vector annotation object must take its `objectCaching` from `vectorObjectCaching`**, exported by `@osdlabel/fabric-annotations` and the packages that re-export it. `getFabricOptions`, `buildFabricObjectFromGeometry` and `createFabricObjectFromRawData` already do. Decide it from the paint the object ends up with: clearing a fill afterwards changes the answer. The setting is decided once, so if you change the paint of a live object with `set()`, apply it again:

```ts
object.set({ opacity: 0.5 });
object.set({ objectCaching: vectorObjectCaching(object) });
```

Fabric does not serialize the setting, so saved annotations are not affected.

## skipOffscreen: false

Fabric's default `skipOffscreen: true` skips rendering objects whose bounding boxes don't intersect the visible canvas area. However, Fabric's offscreen culling doesn't account for rotation in the `viewportTransform`. An object that's visible on the rotated canvas may have a bounding box (computed in unrotated space) that falls outside the canvas rectangle, causing it to be incorrectly culled.

Setting `skipOffscreen: false` disables this optimization, ensuring all objects render regardless of the viewport transform.

## Event routing

The `FabricOverlay` uses an OSD `MouseTracker` to intercept pointer events before OSD processes them. The routing depends on the current mode:

### Navigation mode

The MouseTracker is disabled (`setTracking(false)`). Events fall through to OSD's own tracker for pan/zoom. Fabric objects are set to `selectable: false` and `evented: false`.

### Annotation and paint mode

The MouseTracker intercepts events in `preProcessEventHandler`. Paint mode, for a tool that paints into an annotation (the segmentation brush), routes input as annotation mode does, with every object inert and group selection off, and differs in one rule, marked below:

```
pointerdown:
  ├── A pen or mouse, while a touch
  │   press (or pan) is in progress?      → The touch is a hand at rest: undo
  │                                         its press (see "Cancelled
  │                                         presses") or end its pan, hold
  │                                         it, then route this press as below
  ├── Paint mode, a second contact of the
  │   press's own type?                   → End and commit the stroke, then
  │                                         hold the newcomer (next rule)
  ├── A second pointer? → Stop propagation, hold it (see "A second pointer")
  ├── Ctrl/Cmd held?    → Pan passthrough: enable OSD nav, let event propagate
  └── Normal click?     → Stop propagation, forward to Fabric (ending a pan
                          whose lift went unseen, OSD nav included)

pointermove:
  ├── A held pointer's, a button down? → Stop propagation, nothing else
  ├── Pan gesture active?              → Let OSD handle it, unless it is the
  │                                      pan's mouse or pen with no button
  │                                      down: its lift went unseen, so end
  │                                      the pan, re-disable OSD nav, then
  │                                      as below
  ├── The pressing mouse or pen's,
  │   primary button up (a chord)?     → End the press (see "Releases OSD
  │                                      never reports"), then as below
  └── Otherwise?                       → Stop propagation; forward to Fabric
                                         if it is the pressing pointer's, or,
                                         with no press in progress, any but a
                                         held pointer's

pointerup:
  ├── A held pointer's?   → Stop propagation, nothing else
  ├── Pan gesture active? → End gesture, re-disable OSD nav
  └── Otherwise?          → Stop propagation; the pressing pointer's is
                            forwarded to Fabric at once, ending the gesture

pointercancel:
  ├── A held pointer's?   → Stop propagation, nothing else
  ├── Pan gesture active? → End gesture, re-disable OSD nav
  └── Otherwise?          → Stop propagation, undo the press (see "Cancelled presses")

lostpointercapture:
  └── The pan's pointer's? → Its lift went unseen (see "A second pointer"):
                             end the pan, re-disable OSD nav

scroll:
  └── Ctrl/Cmd held? → Manual viewport.zoomBy() (OSD scroll-zoom is disabled)
```

#### The scroll-zoom anchor

Two rules govern the point that manual zoom anchors on, both encoded in the pure `computeScrollZoom`:

- **The anchor is element-relative.** `viewport.pointFromPixel` subtracts only OSD's own margins; it expects a pixel in the viewer element's coordinate space. Passing `clientX` / `clientY` offsets the anchor by wherever the viewer sits in the window, so the view drifts away from the cursor — and the offset changes when the page enters fullscreen or scrolls.
- **The anchor is flip-mirrored.** When the viewport is flipped, x has to be mirrored around the container width before conversion, exactly as OSD's own `onCanvasScroll` does. `mirrorScreenX` is shared with `imageToScreenFlipAware` and `screenToImageFlipAware` so the three sites cannot disagree.

A wheel event with no vertical delta produces no zoom at all — a purely horizontal trackpad shear must not be read as "scroll down".

### Forwarding to Fabric

Events are forwarded by dispatching a synthetic `PointerEvent` on Fabric's upper canvas element. This is necessary because the original DOM event targets the MouseTracker's element, not Fabric's canvas.

A **re-entrancy guard** (`_forwarding` flag) prevents infinite loops: a synthetic event that bubbles from Fabric's upper canvas reaches the container div, where the MouseTracker would intercept it again. The guard ensures the bubbled-back event is ignored.

That guard has a second, less obvious role: it is what makes double-click detection possible, below.

The guard is not enough on its own, which is why the press is dispatched **non-bubbling** while the move and release are not. OSD's `onPointerDown` calls `GesturePointList.addContact()` _before_ it honours `eventInfo.stopPropagation`, so the guard cannot keep the bubbled press out of OSD's contact bookkeeping — only not dispatching it into the container can. Fabric loses nothing, because it binds `pointerdown` on the upper canvas itself and the event arrives AT_TARGET.

The symptom was touch-only because `addContact()` clamps an implausible count back to one for `"mouse"` and `"pen"` and warns, but not for `"touch"`. Mouse input therefore worked while logging `GesturePointList.addContact() Implausible contacts value` on every press in annotation mode; touch was left at two contacts, and OSD's handlers key off exact counts.

The move must keep bubbling. Fabric moves `pointermove` from the canvas to the document for the duration of a press, so a non-bubbling move would reach Fabric only between presses. The bubbled copy re-enters the tracker's element, but only updates a position OSD already has.

The release must reach the document too — Fabric binds `pointerup` there — but it must **not pass through the tracker's element on the way**. OSD's `updatePointerUp` removes a contact before it honours `stopPropagation`, exactly as `onPointerDown` adds one. That was survivable while every release was forwarded from `releaseHandler`, which OSD calls _after_ removing the contact, so the bubbled copy hit `removeContact()`'s floor at zero. But the releases described below are forwarded from `preProcessEventHandler`, _before_ OSD has processed the real event, and there the bubbled copy removed a live contact: the second finger that revealed a lost release was then counted as a fresh first contact and reported as a press of its own. So the release is dispatched on the container's **parent**, the viewer canvas. It bubbles to the document from there, and the viewer canvas's own OSD tracker is disabled in every mode that forwards. See [#175](https://github.com/osdlabel/osdlabel/issues/175).

```ts
private _forwardToFabric(type: string, originalEvent: PointerEvent, pressSeq?: number): void {
  if (this._forwarding) return;  // Guard: ignore bubbled-back events
  this._forwarding = true;
  try {
    const syntheticEvent = new PointerEvent(type, {
      clientX: originalEvent.clientX,
      clientY: originalEvent.clientY,
      // ... all other properties copied from original
      // Only the press is withheld from the container; see above.
      bubbles: type !== 'pointerdown',
      // A release always reports the primary button up, whatever revealed it.
      button: type === 'pointerup' ? 0 : originalEvent.button,
      cancelable: true,
    });
    // Presses carry their sequence, keyed on the event the tool receives.
    if (pressSeq !== undefined) this._pressSeqByEvent.set(syntheticEvent, pressSeq);
    // The release starts above the tracker's element; see above.
    const target =
      type === 'pointerup' ? this._fabricContainer.parentElement : this._fabricCanvas.upperCanvasEl;
    target.dispatchEvent(syntheticEvent);
  } finally {
    this._forwarding = false;
  }
}
```

**Releases OSD never reports.** `releaseHandler` fires only when OSD's contact count for the pointer type returns to zero, and never for a `pointercancel`. The lift of the pointer that pressed and a cancel are therefore handled in `preProcessEventHandler` (see "A second pointer" and "Cancelled presses"), and two more inputs end a press there with a forwarded release, `_endPendingPress`, which **carries the pressing pointer's id**, because Fabric drops every non-primary pointer:

- **A second finger in paint mode.** A second contact of the press's own type landing mid-stroke turns the gesture into a pinch that would keep feeding moves to the stroke, and it would be committed only when the first finger lifted, with a streak along the pinch. So in paint mode the stroke ends, and is committed as it stands, at that press; the newcomer is then held like any other second pointer. Annotation mode keeps the rule of "A second pointer": the first finger's gesture goes on until its own lift.
- **A chord.** With a mouse or pen, releasing the primary button while another is held arrives as a `pointermove` with the primary bit of `buttons` clear, and the eventual `pointerup` names the other button, which OSD ignores (`updatePointerUp` returns early for any `button` but 0). No release would ever be reported, so the pending press is ended on that move. Touch is excluded: a touch contact reports `buttons: 1` for its whole life.

Such a release is consumed as a plain release, never paired into a double click, and, like every forwarded release, it reports `button: 0`, because Fabric drops a `pointerup` with any other button and the event that revealed the end (a chord's move, say) need not carry 0 itself. The brush adds a belt to these braces: it tracks the pointer that started a stroke, ignores moves from any other, and treats a move with the primary button up as a lost release, committing the stroke rather than painting on.

### Double clicks

Neither of the two obvious sources works here, and both are worth ruling out explicitly before reaching for them again.

**Fabric's `mouse:dblclick`** is raised from a native `dblclick` listener on the upper canvas — but that canvas is `pointerEvents: 'none'`, so the browser's `dblclick` targets the container instead and the upper canvas only ever receives the synthetic _pointer_ events forwarded above. For the same reason `PointerEvent.detail` is `0` on every event a tool sees, so a tool cannot detect the gesture itself. Testing `event.detail === 2` in `onPointerDown` compiles, type-checks, and can never be true — that was [#168](https://github.com/osdlabel/osdlabel/issues/168).

**The MouseTracker's own `dblClickHandler`** is worse: the synthetic event dispatched by `_forwardToFabric` bubbles back to the container the tracker is attached to, and OSD counts that copy as a second click. Every _single_ click fires it.

**The container's native `dblclick`** does fire — that is where the browser's own event lands, and it carries the platform's timing and movement thresholds, which is genuinely attractive. It is rejected for a different reason: it is a bare notification. It does not say which two presses produced it, and its thresholds are not inspectable, so a tool that accumulated points on those presses cannot work out which of its vertices belong to the gesture. That correlation is the hard part of this problem (see below), and it is the one thing the platform event cannot give.

So `FabricOverlay` pairs releases itself, in `_detectDoubleClick`, called when the pointer that pressed lifts (from `preProcessEventHandler`; see "A second pointer") — where the `_forwarding` guard has already excluded the synthetic copies, leaving exactly the real stream. Subscribe with `overlay.onDoubleClick(cb)`; the framework hooks route it to the active tool's optional `onDoubleClick`.

#### The gates

A release counts as a click only if it is _quick_ — close in time and space to **its own** press, so a drag is not a click — and two clicks pair only if they are close to **each other**. All four thresholds are read off the tracker rather than redeclared, so they follow OSD's defaults:

| gate                       | threshold                                         | default        |
| -------------------------- | ------------------------------------------------- | -------------- |
| release → its own press    | `clickTimeThreshold` / `clickDistThreshold`       | 300 ms / 5 px  |
| release → previous release | `dblClickTimeThreshold` / `dblClickDistThreshold` | 300 ms / 20 px |

The tracker is constructed without `dblClick*` options, so a viewer-level override does not reach it. Ctrl/Cmd releases are excluded — that is the pan pass-through trigger, not a click. Bookkeeping runs even with no subscribers, so `_lastClick` always reflects the most recent click rather than whatever was left when the last subscriber went away.

#### Pairing state and tool switches

Subscribing resets any pending pairing, so a click made before the call cannot pair with the first click after it. The framework hooks resubscribe whenever the effect that owns the subscription re-runs — on a change of overlay, active cell, active viewer control, image, or tool — and `setMode` cannot cover the last of those, since switching tools stays in annotation mode and its own reset early-returns. Of those inputs, the tool switch is the only one that can plausibly land between the two clicks of a gesture; the rest require a separate user action.

That trade is deliberate. A tool switch driven from _inside_ a click — a drawing tool hitting its constraint limit and reverting to select — also resubscribes, and swallows a pair that was genuinely in progress. Losing a double click there is the smaller harm; the alternative is a click made under the previous tool finishing and cancelling a path the user has only just started.

Subscribers are dispatched from a snapshot of the set, with a membership check. A `Set` iterator visits entries added while it runs, so a callback that resubscribes synchronously would otherwise hand the gesture to a tool created after it; the membership check restores what live iteration gave for free, skipping a subscriber that was removed — by unsubscribing, or by `destroy()` — before the loop reached it. Membership is by identity, so re-subscribing the _same_ function reference mid-dispatch still receives the gesture; both framework hooks pass a fresh closure per subscription. A subscriber that throws does not keep the rest from the gesture: each is called, and the first error is rethrown after the last.

#### What tools receive, and the vertex it costs them

The gesture delivers both of its `pointerdown`s — and the second `pointerup`, so `onPointerUp` also precedes `onDoubleClick` — before the tool hears about the double click, so a tool that accumulates points on press has already picked up extra vertices. Not always two, though — which is what makes this subtle:

- a press landing on an existing annotation is suppressed by the hooks and never reaches the tool;
- a press may have closed the path instead.

So the count is two, one, or none, and a tool cannot simply pop.

The overlay therefore says which presses they were, rather than leaving the tool to infer it. Every forwarded `pointerdown` carries a monotonic **press sequence**, readable with `ToolOverlay.pressSeqOf(event)`, and `onDoubleClick` receives the pair of sequences that formed the gesture. A tool that accumulates on press stamps each entry with the sequence that placed it, and drops the tail entry only when it carries the _second_ press's sequence and the entry before it carries the first's. The path therefore still ends at the double-clicked point: the gesture's first press places a real vertex, and only its second is redundant.

That makes all three counts one rule. A suppressed press never reached the tool, so no entry carries its sequence — and a gesture that contributed only one vertex leaves it alone, because that vertex is the endpoint the user asked for rather than an artefact. A press that closed the path added no entry to drop. There are no bounds to compose and no window in which a user's own vertex can be mistaken for the gesture's — which the previous screen-distance test did have, narrowly, when the first press was suppressed and the preceding vertex fell inside its bound ([#176](https://github.com/osdlabel/osdlabel/issues/176)).

Two details carry the guarantee. `pressSeqOf` is keyed on the **synthetic** event the overlay dispatched — the one the tool actually receives — and is populated only for presses, so any other event returns `undefined`. And `undefined` needs no special case: it fails the same equality check as any other non-match, so an entry the overlay did not place is never removed.

#### Touch

Touch reaches this layer as of [#175](https://github.com/osdlabel/osdlabel/issues/175). It previously did not: the synthetic `pointerdown` bubbled back to the container, OSD counted the contact twice, and `GesturePointList.addContact` clamps that only for mouse and pen — so a touch list never returned to zero contacts and `releaseHandler`, which this detection then ran from, was never called. The press is now dispatched non-bubbling, so the count is correct and a double tap pairs like a double click. That was a property of the forwarding design rather than of this pairing.

### Cancelled presses

When the OS or the browser takes a touch or pen contact away mid-gesture (an edge swipe, palm rejection, a system dialog, an orientation change), the browser sends `pointercancel` for it and no `pointerup`. The viewer's elements are `touch-action: none`, so the browser never cancels a touch to scroll the page: a cancel always comes from outside it.

Nothing downstream handles the event on its own. OSD's `MouseTracker` answers a cancel with `stopTrackingPointer` and never calls `releaseHandler`, and Fabric has no `pointercancel` handling. Before the overlay handled it, Fabric's transform stayed open. The shape stayed where the finger had left it while the stored geometry kept the old one, so labels, measurements and exports disagreed with the screen. The `pointermove` and `pointerup` listeners Fabric adds to the document on a press stayed attached, so the next movement of any pointer (a hover, a drag on empty canvas) carried the shape on, and the next release anywhere committed it there. A drawing tool's preview stayed painted, and a tap on the toolbar committed it.

**Cancel means revert**, the platform's meaning for the event. `_cancelPress` runs from `preProcessEventHandler`, which is where OSD hands the overlay a `pointercancel`. It acts only for the pointer that pressed (but see "A palm, or a resting finger", below), in annotation and paint mode alike, in three steps:

1. **Put the object back.** Fabric's `transform.original` holds the transformed object's placement at the press (position, scale, skew, angle, flip); its `originX` / `originY` are the transform's anchor, not the object's origin, so they are left alone. A polyline or polygon's points are not in it, so the overlay copies them on Fabric's `before:transform`, which fires before a control's `mouseDownHandler` and so also before the vertex the editor's insert handle adds on the press. Clearing `actionPerformed` keeps Fabric from firing `object:modified`.
2. **Tell subscribers**, through `overlay.onPointerCancel(cb)`, with the event and the press's sequence. The framework hooks route it to the active tool's optional `onPointerCancel`. Every subscriber hears of the cancel even if one before it throws; the first error is rethrown once step 3 is done. A shape tool or the free-hand tool drops its preview (`BaseTool`'s default calls `cancel()`). A polyline drops the vertex that press placed, found by its sequence as for a double click, and keeps the rest. The select tool passes it to the vertex editor, which drops a pending long press, rebuilds its handles for the restored points, and puts back the vertex `Delete` targeted before the press: an insert handle's press targets the vertex it inserted, and once the revert has taken that vertex out, the key would name the one that slid back into its index. `enableLiveDecorationUpdates` subscribes too: state never changed, so nothing else would re-run the providers, and the last live frame (a label where the finger was) would outlive the gesture. It re-derives the decorations from state on the next frame.
3. **End Fabric's gesture** with a forwarded `pointerup`, after placing the object's controls. A release is the only way to run Fabric's own cleanup of the transform, its document listeners and its rubber band. It is built from the press rather than copied from the cancel, because Chrome's `pointercancel` carries `button` -1, which `__onMouseUp` takes for a right or middle button and returns on. It lands at the press's position, on what the press landed on, and `selection` is off while it runs, so it applies no rubber-band selection. With `actionPerformed` cleared it commits nothing. Nothing marks it: to Fabric, and to the tool's `onPointerUp`, it is an ordinary release, so step 2 is a tool's only notice of the cancel.

The order is load-bearing twice over. The release fires Fabric's `mouse:up`, on which a shape tool commits its preview, so the tool must have dropped the preview before it. And the controls are placed only after the subscribers: the editor's handles may still be the ones built for the vertex the revert has just taken away, and placing them would read past the end of `points`.

The release starts above the tracker's element, as every forwarded release does ("Forwarding to Fabric"), so OSD does not count it; OSD's own `updatePointerCancel`, which runs after `preProcessEventHandler`, removes the contact. The `_forwarding` guard keeps it out of `releaseHandler`, so it is no click.

The segmentation brush discards a cancelled stroke rather than committing it, because the platform cancels a pointer when it decides the input was not meant for the page. On an iPad that is palm rejection: iPadOS delivers a resting hand as a touch and cancels it a moment later, and committing on that cancel left a dot in the mask. The brush inherits `BaseTool`'s `onPointerCancel`, which discards the stroke, so the release that follows finds nothing to commit.

**A palm, or a resting finger.** A touch never wins over a pen or a mouse. The platform does not always cancel a palm before the pen lands: on an iPad the hand often rests first, and is still an ordinary touch press when the pencil touches down. And it has no cause to cancel a finger left on a touchscreen while the other hand takes the mouse. Either way the touch was a hand at rest, so a pen or a mouse pressing while a touch press is in progress reveals it: the overlay cancels the touch's press exactly as above, with that `pointerdown` as the event subscribers receive (its type, `pointerId` and `pointerType` are the new pointer's, so a subscriber identifies the cancelled press by its sequence), holds the rest of the touch to its lift (see "A second pointer"), and lets the new press through as the real one. A touch's Ctrl/Cmd pan gives way the same way, except that it is ended rather than undone (the view stays where it went), and no subscriber hears of it, since no tool saw it. Holding the pen or mouse instead would swallow the whole of its stroke, and the finger's lift would then commit what the finger did: the dot a resting finger leaves in a mask, a shape it nudged. Any press of the pen or mouse counts, whatever its button or modifiers, since a right-button or Ctrl/Cmd press shows as plainly where the hand is; the press then does what it would anyway (a Ctrl/Cmd press pans, and a right or middle press starts nothing, since OSD passes it to no handler the overlay registers). So a tap on a touchpad (iPadOS with a Magic Keyboard, and touchscreen laptops, report the touchpad as a mouse), a press of a side button or a right click undoes a resting finger's gesture too. The rule runs one way: a finger beside a pen or mouse press (a pan included) is held, and so are a pen and a mouse beside each other's.

What the press did outside the gesture stands, as focus does after a cancelled press: an object it selected stays selected, and a polyline press that closed the path committed the polygon on the press, before the cancel. The press's pairing state is dropped, so the clicks either side of a cancelled press cannot pair into a double click.

`lostpointercapture` is not treated as a cancel. The browser sends it after the `pointerup` or `pointercancel` that ends a press, and nothing in the overlay releases capture mid-press. It ends only a pan whose lift went unseen ("A second pointer", below). Custom-control mode is untouched: its handlers hear no cancel, and the drag controls disarm on the next move with no button held.

`apps/dev/tests/e2e/touch-cancel.spec.ts` drives all of this through CDP's `touchCancel`, which produces a genuine `pointercancel`.

### A second pointer

OSD's `MouseTracker` counts contacts per pointer type. It calls `pressHandler` only for the first contact of a type to go down, and `releaseHandler` only for the last to lift. So when the finger that pressed lifts while a second finger is still down, OSD calls no `releaseHandler`. The second finger's lift, later, is the one it reports, and the platform marks that finger non-primary (`isPrimary: false`), which Fabric ignores (`_isMainEvent`). When the overlay forwarded releases only from `releaseHandler`, neither lift reached Fabric as a release, and its transform stayed open. The result was the drift of an unhandled cancel. The canvas showed the edit while the stored geometry kept the old shape. The next movement of any pointer (a mouse hover, a later touch) carried the shape on, and the next release committed it there. A drawing tool's preview stayed uncommitted until a tap on the toolbar committed it, stretched to the button.

**The lift of the pointer that pressed is a release.** `preProcessEventHandler` sees every `pointerup` before OSD's own bookkeeping, so `_releasePress` ends the gesture there for the pointer that pressed. It forwards the release, which commits through `object:modified` or a drawing tool's `mouse:up` as a mouse release would, and qualifies it as a click. It does so for every such release, not only when another pointer is down, so there is one path. When OSD then reports the same `pointerup` to `releaseHandler`, as it does for a lone contact, the event is marked handled and skipped. Forwarding it twice would cost Fabric nothing, since it unbinds its release listener after the first. Qualifying it twice would not be harmless: the second finds no press and clears the click the first recorded, so no two taps would pair.

**Any other pointer that goes down meanwhile is held.** `_isSecondPointer` decides on `pointerdown`. A pointer is held if the platform does not call it primary (a finger put down while another touches the screen), or if it is of another type while a press is in progress (a palm beside a pen, a finger beside a mouse, a pen beside a mouse). OSD counts each type apart, so it reports that second press, and the platform calls it primary, so Fabric would take it for the gesture's own pointer. A Ctrl/Cmd pan is its pointer's press here: a finger or a pen landing while the mouse pans is held too. It used to take Fabric's gesture over, so it painted or moved what it landed on, the pan stopped, and OSD's navigation stayed on in annotation mode, since only the pan's own lift turned it off. A right or middle press is no press in progress: OSD reports it to no handler the overlay registers, so it starts nothing, and a pointer pressing beside it is routed as if alone. The one exception is a pen or mouse beside a touch press or pan, which wins ("A palm, or a resting finger", above). Nothing a held pointer does reaches Fabric, OSD's gesture handling or the page: not its press, its moves or its lift. Its events carry `preventGesture`, so OSD neither captures it nor calls its press or release handlers for it nor starts a pinch with it; OSD still counts its contact, and removes it again on its lift. It starts nothing until it lifts and presses again. Two related rules hold while a press is in progress. Only the pressing pointer's moves reach Fabric, so a mouse hovering beside a finger's drag does not pull the shape after it. And a release OSD reports for a pointer the overlay never saw press (pressed outside the viewer, released over it) does not end the press.

Annotation mode defines no two-finger gesture. The overlay's tracker registers no `pinchHandler`, OSD's own navigation is off, and a held finger's events stop at the overlay, so a second finger does not pinch-zoom. Paint mode differs in one respect: a second finger ends the stroke where it lands ("Releases OSD never reports"), and is then held.

A missed lift holds other input up only until the overlay sees that the pointer has lifted. A held pointer is let go on its `pointerup` or `pointercancel`, and, should that go unseen, on its next `pointerdown` or on a move over the image with no button down, either of which means it has lifted. A press or a pan whose lift went unseen ends the same two ways. A move of its mouse or pen over the image with no button down ends it: a press through the chord rule ("Releases OSD never reports"), which commits it as its release would have, and a pan with OSD's navigation turned off again. And a pointer of its own type that the platform calls primary is never held: it can only be pressing because the lost pointer has lifted, so it starts a gesture of its own, as it always has, ending a pan. A pan also ends when the overlay's element loses its pointer's capture, which OSD took at the pan's press. Chrome takes the capture back on the pointer's first move with no button down, wherever that move lands, so a pan whose release was swallowed ends even when the mouse goes on to hover over the toolbar rather than the image. A press does not end that way: ending a press commits it where the pointer is, and that move is off the image. `setMode` forgets all of it. Until then, a pointer of another type is held as beside any press, unless it is a pen or a mouse beside a touch, which takes over. So after the mouse's lost lift, a finger can start nothing until the mouse hovers over the image or presses again (or, for a pan, the browser takes back its capture). Not every pen hovers, and none out of range does, so after a pen's lost lift a finger or the mouse may start nothing until the pen touches down again.

Nothing here reads OSD's contact count. A held pointer is still counted, so a path that waited for the count to drop would miss the pressing pointer's lift whenever another contact of its type rests, and with it the click that lift qualifies: a double tap whose first tap overlapped a brief touch of another finger would never pair. Forwarded releases are dispatched above the tracker's element, so they leave the count alone, and it is exact throughout.

Custom-control mode is untouched: its handler hears what OSD reports.

`apps/dev/tests/e2e/touch-second-finger.spec.ts` drives this with two CDP touch points. One finger moves, resizes or draws; a second goes down and moves; the first lifts; then the second moves and lifts. A CDP `touchEnd` that lists touch points lifts only those, which the spec checks the page saw.

## Saving edits

Fabric reports a finished move, resize or rotation with `object:modified`. Both bindings save it through `enableObjectModifiedCommits` (from `osdlabel`). Three properties of that event decide how:

- **It fires while the transform is still current.** Fabric ends the transform only after its listeners return. A commit that rebuilds the canvas at once removes the edited object mid-transform; Solid's store runs the rebuild synchronously, so it did. Fabric's discard then ended the transform itself and reported the same edit again, and every Solid drag was committed twice. So every commit waits for a microtask, by which time Fabric has finished the pointer release.
- **A multi-selection is reported as one event about the selection.** The target is the `ActiveSelection` itself, which has no annotation id. Every member is still inside it, its `left`/`top`/scale/angle relative to the group. Fabric does not dissolve the selection first. It bakes the group's transform into each member only when the selection is discarded, and fires nothing then. So the commit dissolves it (`dissolveGroupSelection`) and reads each member on its own. It saves them all with one `UPDATE_ANNOTATIONS`, so the canvas is rebuilt once. Then it selects the same annotations again once the rebuild has added their new objects (`reselectWhenAdded`). A selection discarded before the event, say by a tool switch mid-drag, commits the members it held when the transform began (`before:transform`).
- **A stretch baked into a rotated member skews it.** A rectangle would become a parallelogram and a circle an ellipse, which their geometry cannot record. So every selection is uniform-only (`configureGroupSelection`): four corner handles that keep proportions whatever the modifier, the rotation handle, no side handles, and skew locked. Uniform scale commutes with rotation, so each baked member is still the shape it was. A point's dot does take the scale, though a point has no size: `processObjectModified` redraws any point whose object is scaled or skewed at its style's radius, the `radius` its `Circle` was saved with.

Group selection itself, by drag-box or Shift+click, belongs to the select tool. `setMode('annotation')` turns Fabric's `canvas.selection` off each time it enters annotation mode, paint mode keeps it off, and `SelectTool` turns it on while active. A host driving the overlay without the library's tools, and wanting drag-box selection, sets it after each `setMode('annotation')`. When it was on for every tool, a drawing drag across existing shapes also ran Fabric's drag-box. It left them selected, and, once the canvas was rebuilt, the selection held objects no longer on it.

A mask never joins a group transform. Painting is the only way to change a mask, so its Fabric image is locked against moving, scaling and rotating, but Fabric checks only the transform target's locks, and the target of a group drag is the `ActiveSelection`. A drag-box that touched a mask's box carried the mask's image along with the shapes, while its geometry and pixels stayed where they were, and since a mask's object is reused across rebuilds while its pixels are unchanged, the displaced image outlived the commit. So `SelectTool` drops every member locked against moving from a multi-selection before configuring it: if one member is left it becomes the active object, and if none is left the selection is discarded. A mask is still selected, and deleted, on its own. The cache that reuses mask objects also rebuilds one that no longer sits where its payload places it.

## How annotations stay correct under rotation/flip

Annotations are stored in **image-space** — pixel coordinates relative to the full-resolution image. The `viewportTransform` matrix maps these to screen-space for rendering. This design means:

1. **Existing annotations** visually rotate/flip with the image automatically — the same matrix transforms both tiles and annotation objects.

2. **New annotations** drawn while rotated/flipped get correct image-space coordinates. Fabric's `scenePoint` (used by annotation tools via `getScenePoint()`) is computed by inverse-transforming the screen pointer through the `viewportTransform`. The inverse of a rotation+scale+flip matrix yields the original image-space coordinates.

3. **Moved/resized annotations** report their properties (left, top, width, height) in image-space because Fabric objects live in scene-space (which is image-space in this setup). The `viewportTransform` is a view transform only — it doesn't modify object coordinates.

No annotation data is ever modified by rotation or flip. The view transform is purely a rendering concern.

## Lifecycle summary

```
1. ViewerCell mounts
   └── Creates OSD Viewer
       └── OSD fires 'open'
           └── FabricOverlay constructor:
               ├── Creates <canvas> element over OSD
               ├── Creates Fabric.Canvas on it
               ├── Overrides getZoom()
               ├── Creates OSD MouseTracker
               ├── Subscribes to animation/resize/open/flip/rotate events
               └── Initial sync()

2. User pans/zooms
   └── OSD fires 'animation' (every frame)
       └── sync()
           ├── computeViewportTransform(viewer)  → 6-element matrix
           ├── fabricCanvas.setViewportTransform(matrix)
           └── fabricCanvas.renderAll()          → synchronous

3. User applies rotation/flip
   └── applyViewTransform(cellTransform)
       ├── Compute effective rotation (add 180° for vertical flip)
       ├── viewport.setFlip(isFlipped)           → immediately
       ├── viewport.setRotation(rotation, true)  → immediately (no spring)
       └── sync()                                → recompute matrix

4. ViewerCell unmounts
   └── overlay.destroy()
       ├── MouseTracker.destroy()
       ├── Remove all OSD event handlers
       ├── Fabric canvas.dispose()
       └── Remove <canvas> from DOM
```

---

# Minimal Viewer

A complete, minimal annotation setup with a single image and unrestricted tools.

<MinimalViewerDemoWrapper />

```tsx

const images: ImageSource[] = [
  {
    id: createImageId('demo'),
    tileSource: 'https://openseadragon.github.io/example-images/highsmith/highsmith.dzi',
    label: 'Demo Image',
  },
];

const contexts: AnnotationContext[] = [
  {
    id: createAnnotationContextId('default'),
    label: 'Default',
    tools: [
      { type: 'rectangle' },
      { type: 'circle' },
      { type: 'line' },
      { type: 'point' },
      { type: 'polyline' },
    ],
  },
];

function App() {
  return (
    <div style={{ width: '100vw', height: '100vh' }}>
      <Annotator images={images} contexts={contexts} />
    </div>
  );
}

render(() => <App />, document.getElementById('app')!);
```

This gives you:

- A full-screen image viewer with pan/zoom
- All 5 drawing tools available in the toolbar
- Keyboard shortcuts for tool selection
- Selection, move, resize, and rotate for created annotations
- Filmstrip sidebar (single image) and status bar

---

# Multiple Annotation Contexts

A setup with multiple annotation contexts for classifying different types of features, each with its own set of allowed tools and count limits.

<MultipleContextsDemoWrapper />

```tsx

const images: ImageSource[] = [
  {
    id: createImageId('sample-1'),
    tileSource: 'https://openseadragon.github.io/example-images/highsmith/highsmith.dzi',
    label: 'Region North',
  },
  {
    id: createImageId('sample-2'),
    tileSource: 'https://openseadragon.github.io/example-images/duomo/duomo.dzi',
    label: 'Region South',
  },
];

const contexts: AnnotationContext[] = [
  {
    id: createAnnotationContextId('buildings'),
    label: 'Buildings',
    // Only annotate buildings in specific regions
    imageIds: [createImageId('sample-1'), createImageId('sample-2')],
    tools: [
      // Up to 10 building outlines per image
      { type: 'rectangle', maxCount: 10, countScope: 'per-image' },
      // Up to 5 freehand boundaries total for irregular shapes
      { type: 'polyline', maxCount: 5 },
    ],
  },
  {
    id: createAnnotationContextId('roads'),
    label: 'Roads',
    tools: [
      // Trace road segments with lines
      { type: 'line', maxCount: 20, countScope: 'per-image' },
      // Mark intersections
      { type: 'point', maxCount: 15 },
    ],
  },
  {
    id: createAnnotationContextId('landmarks'),
    label: 'Landmarks',
    tools: [
      { type: 'rectangle' },
      { type: 'circle' },
      { type: 'line' },
      { type: 'point' },
      { type: 'polyline' },
    ],
  },
];

function App() {
  return (
    <div style={{ width: '100vw', height: '100vh' }}>
      <Annotator
        images={images}
        contexts={contexts}
        showContextSwitcher={true}
        filmstripPosition="left"
        maxGridSize={{ columns: 2, rows: 1 }}
        displayedContextIds={[
          createAnnotationContextId('buildings'),
          createAnnotationContextId('roads'),
        ]}
        onAnnotationsChange={(annotations) => {
          console.log(`Total annotations: ${annotations.length}`);
        }}
      />
    </div>
  );
}

render(() => <App />, document.getElementById('app')!);
```

## Key features demonstrated

- **Context Switching** — use `showContextSwitcher={true}` to enable the built-in UI for switching tasks
- **Displayed contexts** — `displayedContextIds` shows annotations from Buildings and Roads contexts as a read-only overlay, even when another context is active
- **Multiple contexts** with different tool constraints (Buildings, Roads, Landmarks)
- **Image scoping** — contexts can be restricted to specific images in the dataset
- **Per-image counting** — constraints can limit annotations per individual image
- **Global counting** — constraints can also limit annotations across the entire image set
- **Callbacks** for annotation changes and constraint status updates

---

# Custom Toolbar

Use `AnnotatorProvider` and `useAnnotator()` to build a fully custom annotation UI.

<CustomToolbarDemoWrapper />

```tsx

const images: ImageSource[] = [
  {
    id: createImageId('sample'),
    tileSource: 'https://openseadragon.github.io/example-images/highsmith/highsmith.dzi',
    label: 'Sample',
  },
];

const contexts: AnnotationContext[] = [
  {
    id: createAnnotationContextId('default'),
    label: 'Default',
    tools: [{ type: 'rectangle', maxCount: 5 }, { type: 'circle', maxCount: 3 }, { type: 'line' }],
  },
];

function CustomToolbar() {
  const { actions, uiState, constraintStatus } = useAnnotator();
  const { isToolEnabled } = useConstraints();

  const tools: { type: ToolType | 'select'; label: string }[] = [
    { type: 'select', label: 'Select' },
    { type: 'rectangle', label: 'Rect' },
    { type: 'circle', label: 'Circle' },
    { type: 'line', label: 'Line' },
  ];

  const toolInfo = (type: ToolType) => {
    const status = constraintStatus();
    const s = status[type];
    if (s.maxCount === null) return '';
    return ` (${s.currentCount}/${s.maxCount})`;
  };

  return (
    <div style={{ display: 'flex', gap: '4px', padding: '8px', background: '#1a1a2e' }}>
      {tools.map((tool) => (
        <button
          disabled={tool.type !== 'select' && !isToolEnabled(tool.type)}
          onClick={() => actions.setActiveTool(tool.type)}
          style={{
            padding: '6px 12px',
            border: uiState.activeTool === tool.type ? '2px solid #4f6df5' : '1px solid #555',
            'border-radius': '4px',
            background: uiState.activeTool === tool.type ? '#2a2a5e' : '#2a2a3e',
            color: '#fff',
            cursor: 'pointer',
            opacity: tool.type !== 'select' && !isToolEnabled(tool.type) ? '0.5' : '1',
          }}
        >
          {tool.label}
          {tool.type !== 'select' && toolInfo(tool.type)}
        </button>
      ))}

      <button
        onClick={() => actions.setActiveTool(null)}
        style={{
          'margin-left': 'auto',
          padding: '6px 12px',
          border: '1px solid #555',
          'border-radius': '4px',
          background: '#2a2a3e',
          color: '#fff',
          cursor: 'pointer',
        }}
      >
        Navigate
      </button>
    </div>
  );
}

function AppContent() {
  const { uiState, actions, activeImageId } = useAnnotator();

  actions.setContexts(contexts);
  actions.setActiveContext(contexts[0]!.id);
  actions.assignImageToCell(0, images[0]!.id);

  return (
    <div style={{ width: '100vw', height: '100vh', display: 'flex', 'flex-direction': 'column' }}>
      <CustomToolbar />
      <div style={{ flex: '1', 'min-height': '0' }}>
        <GridView columns={1} rows={1} maxColumns={1} maxRows={1} images={images} />
      </div>
      <StatusBar imageId={activeImageId()} />
    </div>
  );
}

function App() {
  return (
    <AnnotatorProvider>
      <AppContent />
    </AnnotatorProvider>
  );
}

render(() => <App />, document.getElementById('app')!);
```

## Key patterns

- Use `AnnotatorProvider` instead of `Annotator` for full layout control
- Access state via `useAnnotator()` and `useConstraints()`
- The `constraintStatus()` accessor provides reactive count information
- Set contexts and assign images in the content component (inside the provider)

---

# Decorations & Measurements

A full real-world wiring of the decoration system: three built-in providers (measurements, labels, distance lines), each wrapped with `withSelectionEmphasis` so the selected annotation's labels lift visually above the rest. This is exactly what the dev app uses; you can see it running on the [Interactive Demo](/osdlabel/demo/) page, which exposes **Measurements / Labels / Distance** toggles so you can switch each provider on and off live.

Examples use `@osdlabel/solid`; the React equivalents (`@osdlabel/react`) have identical APIs.

## Full wiring

```tsx

  AnnotatorProvider,
  createDistanceProvider,
  createLabelProvider,
  createMeasurementProvider,
  withSelectionEmphasis,
} from '@osdlabel/solid';

const selectedTextStyle = {
  zIndex: 10,
  background: 'rgba(33, 150, 243, 0.9)',
  color: '#fff',
};
const selectedLineStyle = { stroke: '#2196f3', strokeWidth: 3 };

function App() {
  return (
    <AnnotatorProvider
      defaultPixelSpacing={{ x: 1, y: 1, unit: 'px' }}
      decorationProviders={[
        withSelectionEmphasis(
          createMeasurementProvider({
            area: true,
            perimeter: true,
            length: true,
            radius: true,
          }),
          { selectedTextStyle, selectedLineStyle },
        ),
        withSelectionEmphasis(createLabelProvider(), { selectedTextStyle }),
        withSelectionEmphasis(
          createDistanceProvider({
            // Pair every two consecutive point annotations.
            pair: (annotations) => {
              const points = annotations.filter((a) => a.geometry.type === 'point');
              const pairs = [];
              for (let i = 0; i < points.length - 1; i += 2) {
                pairs.push({ a: points[i]!, b: points[i + 1]! });
              }
              return pairs;
            },
          }),
          { selectedTextStyle, selectedLineStyle },
        ),
      ]}
    >
      <AppContent />
    </AnnotatorProvider>
  );
}
```

### What this produces

- Every rectangle / circle / polygon gets an area + perimeter label at its centroid; every circle also gets a radius.
- Every line / polyline gets a length label.
- Every annotation with a non-empty `label` field gets that text rendered at its centroid.
- Every consecutive pair of point annotations gets a dashed connector line plus a midpoint distance label.
- The currently-selected annotation's labels and connectors are tinted blue, thickened, and lifted (`zIndex: 10`) above the crowd.

`defaultPixelSpacing={{ x: 1, y: 1, unit: 'px' }}` is the dev-app default: report measurements in pixels. Swap it for mm to render physical units instead — see the next variant.

## Variant: render in millimetres

Two ways to switch units, used together or separately:

**Per-image** (preferred when calibration varies across the dataset):

```tsx
const images = [
  {
    id: createImageId('ct-slice-42'),
    tileSource: 'https://example.com/ct-slice-42.dzi',
    pixelSpacing: { x: 0.488, y: 0.488, unit: 'mm' }, // DICOM-style
  },
];

<AnnotatorProvider
  images={images}
  // ...
>
```

**Annotator-level fallback** (homogeneous datasets):

```tsx
<AnnotatorProvider
  defaultPixelSpacing={{ x: 0.5, y: 0.5, unit: 'mm' }}
  // ...
>
```

Per-image always wins over the default. Images with no `pixelSpacing` and no default fall back to raw pixels — `px` for lengths and `px²` for areas — so you can mix calibrated and uncalibrated images in one grid without crashes.

See the [Measurements guide](/osdlabel/guides/measurements/) for anisotropic spacing (`x ≠ y`), `SpacingAxis`, and `formatMeasurement` precision controls.

## Variant: pair by annotation label

The dev app pairs consecutive points by document order. For a more semantic pairing — e.g. pair an annotation labelled `"start"` with one labelled `"end"` — replace the `pair` function:

```tsx
createDistanceProvider({
  pair: (annotations) => {
    const start = annotations.find((a) => a.label === 'start');
    const end = annotations.find((a) => a.label === 'end');
    return start && end ? [{ a: start, b: end, id: 'start-end' }] : [];
  },
});
```

The optional `id` on `AnnotationPair` gives the resulting line + label decorations a stable pair id (`distance-line:start-end`, `distance-text:start-end`). Use it when the default `${a.id}-${b.id}` would change across runs (e.g. when annotation ids are regenerated on reload).

## See also

- [Decorations](/osdlabel/guides/decorations/) — the full mental model and provider contract
- [Measurements](/osdlabel/guides/measurements/) — pixel-spacing calibration and physical-unit rendering
- [Interactive Demo](/osdlabel/demo/) — this wiring running live
