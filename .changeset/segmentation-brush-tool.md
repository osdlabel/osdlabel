---
'@osdlabel/annotation': minor
'@osdlabel/annotation-context': minor
'@osdlabel/decoration': minor
'@osdlabel/fabric-annotations': minor
'@osdlabel/fabric-osd': minor
'@osdlabel/geometry': minor
'@osdlabel/mask': minor
'@osdlabel/osd-helper': minor
'@osdlabel/react': minor
'@osdlabel/solid': minor
'@osdlabel/validation': minor
'@osdlabel/viewer-api': minor
'osdlabel': minor
---

Add a raster segmentation brush: paint and erase mask annotations, with pluggable
serialization and COCO RLE built in.

The new `@osdlabel/mask` package holds the pixel storage and codecs. A mask is
stored as a dense buffer covering only the painted bounding box, so painting
stays affordable on deep-zoom images. Masks are held in annotation state in a
neutral canonical encoding; `serialize(state, { maskCodec })` re-encodes the
payload for export and `deserialize(doc, { maskCodecs })` reads it back. The
built-in COCO RLE codec is verified byte-for-byte against `pycocotools`.

## Breaking at runtime

Three behaviour changes: two on the import path, and one for older readers:

- **`deserialize` returns null-prototype maps.** `byImage` and each per-image
  map are now `Object.create(null)`, so a crafted `imageId` cannot reach
  `Object.prototype`. Code calling `byImage.hasOwnProperty(id)` will now throw;
  use `Object.hasOwn(byImage, id)` or `id in byImage`.
- **A mask whose pixels cannot be decoded no longer fails the import.**
  `deserialize` does not throw for it: it leaves the mask out of `byImage` and
  lists it, with its `id` and a `reason`, in the new
  `DeserializeResult.skipped`, so one corrupt annotation does not cost you the
  rest of the document. **A host that does not check `skipped` loses those
  masks silently**, and loses them for good if it then saves over the file.
  `skipped` is empty on a clean load:

  ```ts
  const { byImage, skipped } = deserialize(json, { maskCodecs });
  if (skipped.length > 0) {
    // [{ id, reason }, ...]: warn, refuse the import, or keep the file read-only.
    reportUnloadedMasks(skipped);
  }
  ```

  Schema violations in an annotation that loads and a blown decode budget
  still throw, and so does an annotation whose declared geometry disagrees
  with its payload or its tool (a mask payload under vector geometry, say, or
  mask geometry recorded under another tool) even when its own pixels could
  not be decoded either: those are checked before any mask is decoded. A mask
  payload must declare a mask geometry or none, and one that declares none is
  checked as mask geometry, so it too is refused under another tool, and one
  whose geometry is present but is no geometry (`null`,
  `{ type: 'Rectangle' }`, or `{ downsample: 4 }` with no `type`) is refused
  whatever its tool, rather than skipped when its pixels are corrupt. An
  annotation rebuilt from a COCO segmentation keeps its downsample as
  `geometry: { type: 'mask', downsample: 4 }`, or omits `geometry` to load at
  full resolution.

- **0.24.0 and every earlier release throw on a document that holds a
  mask.** Their `deserialize` validates the whole array at once, and their
  schema knows neither `toolType: 'segmentationBrush'`, nor
  `geometry.type: 'mask'`, nor a raw-data `format` other than `'fabric'`, so one
  mask makes it throw `SerializationError` and the document's vector
  annotations are lost with it. Once users have saved masks, a host cannot roll
  back to 0.24.0 or earlier and still open those documents. Export without
  masks if an older consumer must read the file.

## Breaking for TypeScript consumers

Several types widened. If you compile against these packages, expect errors in
the following places:

- **`Geometry` gained `MaskGeometry`.** Exhaustive `switch (geometry.type)`
  statements — anything relying on a `never` fallthrough, `noImplicitReturns`,
  or exhaustive return-type narrowing — need a `'mask'` case.
- **`GeometryType` gained `'mask'`.** Derived from the `Geometry` union, so any
  `Record<GeometryType, T>` — icon maps, per-shape handlers — needs a new entry,
  the same way `Record<ToolType, T>` does.
- **`ToolType` gained `'segmentationBrush'`.** `ConstraintStatus` (so a hand-built one needs a `segmentationBrush` entry; prefer `computeConstraintStatus`) and any `Record<ToolType, T>` (custom
  toolbars, label maps, icon maps) needs a new entry.
- **`FabricFields.rawAnnotationData` widened** from `FabricRawAnnotationData` to
  `AnnotationRawData`, a union with the new mask envelope. Code reading
  `.fabricVersion`, or passing the value to `deserializeFabricObject`, or
  treating `.data` as a Fabric object, must narrow on `format` first.
- **`UIState` gained `brushRadius` and `brushErasing`.** Code constructing a
  `UIState` literal (custom stores, test fixtures, SSR payloads) should use
  `createInitialUIState()` and spread overrides, rather than listing fields.
- **`OsdFieldsSchema.rawAnnotationData` is now a variant**, so
  `v.InferOutput<typeof OsdAnnotationSchema>` widens correspondingly.
- **`KeyboardShortcutMap` gained `segmentationBrushTool`,
  `increaseBrushRadius`, `decreaseBrushRadius`, and `newMask`.** Passing a
  partial map to `keyboardShortcuts` is unaffected; constructing a complete
  `KeyboardShortcutMap` literal needs the four new keys. Spread
  `DEFAULT_KEYBOARD_SHORTCUTS` instead of listing fields.

  Note the default bindings for `increaseBrushRadius` and `decreaseBrushRadius`
  are `]` and `[`, **the same keys
  as `increaseGridRows` / `decreaseGridRows`**. The brush claims them for the
  whole time it is the active tool, so grid-row resizing is unavailable while
  it is selected. Resizing the brush between strokes is the far likelier intent
  there, but rebind either side if you disagree.

- **`OverlayMode` gained `'paint'`.** Any exhaustive `switch` over it needs the
  new case. Fabric receives pointer input in this mode but objects are inert,
  which is what stops a brush stroke dragging a shape it paints over.
- **`buildFabricObjectFromGeometry` and `createAnnotationFromGeometry` narrowed
  their parameter** from `Geometry` to the new `VectorGeometry`
  (`Exclude<Geometry, MaskGeometry>`). Code that passes a value typed as the
  full `Geometry` union must narrow first.

## Masks are not reconstructible from geometry

Unlike every other geometry, a mask is **not** reconstructible from its
`geometry` alone — that carries only a bounding box and a pixel count, and the
pixels live in `rawAnnotationData`. This is why the two helpers above exclude
masks from their parameter type: passing one is a compile error that points you
at `createMaskAnnotation(snapshot, options)` and `buildMaskFabricObject`, rather
than a `null` or a throw discovered at runtime. A JavaScript caller, who gets no
compile error, now gets a `TypeError` naming those helpers instead of failing
several frames later inside Fabric.

## Masks at a downsample, read through `MaskRaster`

A mask may be stored at a power-of-two `downsample` from 1 to 2^16, each cell
standing for a `d`×`d` block of image pixels, so a coarse mask can cover a
whole-slide region within the cap. The payload's box and the annotation's
geometry (which gains an optional `downsample`) stay in image pixels at every
downsample; the runs cover the box's cells. The box is cell-aligned, cells
along an image edge that is not a multiple of `d` are clipped by it, and
`pixelCount` counts image pixels exactly. A missing `downsample` means 1 and 1
is never written, so full-resolution payloads are unchanged, and the format
string stays `osdlabel-mask`. The brush starts every new mask at full
resolution, whatever the zoom. A stroke on an existing mask paints at that
mask's own downsample, or re-grids it finer, losing nothing, when the view
shows finer and the finer box fits. `BrushStrokeCommit.startDownsample` says
which: the mask's downsample before the stroke. `BrushTargetPreview.box` lets
the cue show the grid the press will use. The grid conventions are in the
Serialization guide.

Every reader goes through `MaskRaster`, a read-only view that makes no promise
about storage: `cells` (the box, in cells), the image size, `downsample`,
`cellCount`, `get`, and `forEachSpan(visit, within?)`. `MaskCodec.encode` takes
one and `decode` returns one, and a decoded canonical payload keeps its runs as
runs without allocating its box. `MaskSnapshot` and `MaskRaster` nest their box
as `cells`, so reading cells as image pixels is a compile error;
`MaskBuffer.cellCount` and `MaskBuffer.cellBounds` are in cells too. `denseRaster` refuses
data that does not fill its box exactly, so a codec's malformed output is
skipped on import rather than loaded truncated; the readers that turn cells
into image pixels refuse a box off its image grid, and a pixel count is always
taken from the spans, never from a raster's own `cellCount`. A payload's
`downsample: null` is refused like any other unusable factor. A codec
receives a downsampled mask only if it sets `encodesDownsampled: true`;
`serialize` refuses to hand one to a codec that has not, rather than let it
misplace the mask. The COCO codecs opt in and export the level-0 mask, refusing
with `CocoRunLimitExceededError` an export that would take more than
`MAX_COCO_RUNS` runs at any downsample — the worst case at full resolution, so
no full-resolution mask is refused — from a counting pass that stops at the
bound (`countCocoRuns` reports the exact cost without exporting). Within it a
coarse mask exports, slowly: 6.7 kB of d=16 alternating cell rows takes about
13 s. The compressed codec streams its string without an array of runs; the
paths that return an array, and `decodeCocoCountsString`, are bounded at
`MAX_COCO_ARRAY_RUNS` (112,813,858, the array limit of Node 21–22's V8; Node
24's is 2^27).
`serialize` reports the refusal as a `SerializationError` whose `cause` is the
codec's error (`SerializationError` now takes a `cause`).

`isCocoInteropSafe` now decides from a mask's runs whether `pycocotools` reads
it back correctly — it truncates runs past 32 bits, misreads deltas below
-2^29, and misplaces a foreground pixel at column-major index 2^32 or past it,
where its box and area are summed in 32 bits (on a large mask the area is
wrong too) — and `COCO_MAX_INTEROP_IMAGE_PIXELS` is 2^29, the image size within
which every mask is safe. It was 2^32 - 1, which pycocotools does not honour. On import `MaskDecodeOptions.downsample` decodes COCO straight
into cells, and `deserialize` passes the `downsample` of the annotation's mask
geometry, so a coarse mask comes back coarse; a payload that is not constant
within each cell is skipped with that reason.

The mask cap is counted in cells: 64 Mi (67,108,864) cells per mask. It is
the cap of the saved format, not a default a host can raise: `MAX_MASK_CELLS`
(in `@osdlabel/mask`, with a copy of the same name and value in
`@osdlabel/validation` that `osdlabel` checks at compile time), enforced by the
validation schema and the decoders, and on write — `encodeCanonical`, `createMaskAnnotation` and `maskAnnotationFields`
throw `MaskCapacityExceededError` past it, so the library never writes a
payload a reader would refuse. Every option that bounds a mask's cells only
lowers it: `deserialize` clamps `maxMaskCells` to it, and the brush clamps
`brushOptions.maxCells`. These count cells, not image pixels: at downsample
`d` a cell is `d`×`d` image pixels, so the same cap covers `d`² times the area.
`MaskCapacityExceededError` reports in the same terms — `requestedCells`,
`maxCells` and `downsample` — and its message gives the cells asked for, the
downsample, and the image-pixel box the limit allows there; it no longer
suggests raising a cap that cannot be raised.

A mask past the **display budget**, `DEFAULT_MAX_MASK_CANVAS_PIXELS` (16 Mi, what iOS
Safari draws), or more than `MAX_MASK_CANVAS_SIDE` (32,767, Firefox's limit)
cells wide or tall, is drawn from a display mip instead of blank or refused:
halved by `majorityCoarsen` until it fits, placed at `d · 2^k`, and never
stored. `brushOptions.maxCanvasPixels` moves the budget (`Infinity`, or
anything not a positive finite number, lifts the area budget; a mask past the
canvas side is still drawn from a mip;
a new options object with an equal budget redraws nothing), and `createFabricObjectFromRawData` and
`buildMaskFabricObject` take it as `maxCanvasPixels`. The renderer throws
`MaskCanvasTooLargeError` only if not even the coarsest mip fits, and
`MaskDisplayMipEmptyError` rather than drawing a set mask blank when the mip
that fits keeps none of its cells (a one-pixel strip, say), each reported
through `onAnnotationRenderError` while the other annotations render. The
brush's `onCapacityExceeded` now receives a `BrushCapacityError`
(`MaskCapacityExceededError | MaskCanvasTooLargeError`). Past the budget or the
canvas side the live preview is drawn from a display mip of the stroke, by the
renderer's rule (the smallest power of two that fits both, `majorityCoarsen`
cell for cell), chosen from the mask's own box, so it is drawn at the level the
committed mask will be: no preview canvas passes the budget or the side, a
stroke past 4,096² stays visible on an iPad while the pointer is down, and a
long drag zoomed far out on a whole-slide image is drawn coarser rather than
refused; the stroke's buffer and its commit stay at full resolution. The brush
refuses a stroke with `MaskCanvasTooLargeError` only when, as for the
renderer, not even the coarsest mip fits. The preview's margin is measured at
that level and never costs it one, under any budget: it stays within the
budget, and within twice the mask's own canvas or 16 Mi, whichever is more, so
a raised budget does not bring back previews many times their mask, and none
is spent on sides the image edge clips (#158). A mask that fits the budget is
previewed in full whatever the budget, and its commit carries the preview to
crop; a commit whose preview was a mip carries no `preview`. A stroke past the
budget whose mip keeps no cell (features all thinner than a mip cell) shows
nothing while painting, as its committed mask would show nothing, and is
reported as a `MaskDisplayMipEmptyError` once committed. The tool reads the
budget at each press from the new optional
`SegmentationBrushToolConfig.getMaxCanvasPixels` (and
`BrushConfigAccessors.getMaxCanvasPixels`), which both bindings feed from
`brushOptions.maxCanvasPixels`.

## New API

- **`@osdlabel/mask`** (new package): `MaskBuffer` (with the optional
  `reserve`), `BoundedDenseMaskBuffer` + `BoundedDenseMaskBufferOptions`,
  `MaskSnapshot`, `MaskRegion`, `MaskCellBox`, `emptySnapshot`,
  `snapshotPixelCount`, `snapshotCellCount`; the raster view (`MaskRaster`,
  `MaskRasterInput`, `MaskSpanVisitor`, `MaskLevel0SpanVisitor`,
  `denseRaster`, `runRaster`, `asMaskRaster`, `isMaskRaster`,
  `toDenseSnapshot`, `rasterToRuns`, `rasterPixelCount`,
  `forEachCheckedSpan`, `forEachLevel0Span`, `decodeCanonicalRaster`);
  downsampling (`MAX_MASK_DOWNSAMPLE`, `assertMaskDownsample`,
  `isMaskDownsample`, `maskDownsampleOf`, `maskGridSize`, `snapshotImageBox`,
  `upsampleSnapshot`, `MaskBoxFields`; `majorityCoarsen` / `CoarsenStrategy`,
  which halve a raster's resolution, `verifyCoarsenStrategy`, which checks a
  strategy against the contract the brush relies on, and `refineRaster`, which
  re-grids a mask finer without loss);
  `stampCircle`, `strokeSegment`, `MaskCapacityExceededError`,
  `MAX_MASK_CELLS`, `assertDecodableArea`, `assertDecodableCount`,
  `assertDecodableOrigin`; the canonical codec
  (`canonicalMaskCodec`, `CanonicalMaskData`, `CANONICAL_MASK_FORMAT`,
  `encodeCanonical`, `decodeCanonical`, `toRuns`, `fromRuns`); the codec
  contract (`MaskCodec`, `MaskDecodeOptions`, `MaskCodecRegistry`,
  `createMaskCodecRegistry`); and COCO (`cocoRleCodec`,
  `cocoRleUncompressedCodec`, `CocoRunLimitExceededError`, `MAX_COCO_RUNS`,
  `MAX_COCO_ARRAY_RUNS`,
  `countCocoRuns`, `COCO_RLE_FORMAT`,
  `COCO_RLE_UNCOMPRESSED_FORMAT`, `snapshotToCocoCounts`,
  `cocoCountsToSnapshot`, `encodeCocoCountsString`, `decodeCocoCountsString`,
  `cocoBbox`, `cocoArea`, `isCocoInteropSafe`,
  `COCO_MAX_INTEROP_IMAGE_PIXELS`); the decode guards `assertBoxInsideImage` (whose optional last argument names the image and downsample, when the box is in cells) and `assertCountableImage`,
  for a third-party codec that honours `maxCells`, and `MAX_IMAGE_SIDE`, the
  longest image side a mask may record (2^26, the same bound the validation
  schema applies); and the COCO payload types
  `CocoRleSegmentation` / `CocoRleUncompressedSegmentation`.
- **`@osdlabel/annotation`**: `MaskGeometry`, `VectorGeometry`,
  `MASK_RAW_FORMAT`, `MaskRawData`, `MaskRawAnnotationData`.
- **`@osdlabel/viewer-api`**: `MIN_BRUSH_RADIUS`, `MAX_BRUSH_RADIUS`,
  `DEFAULT_BRUSH_RADIUS`.
- **`@osdlabel/fabric-annotations`**: `SegmentationBrushTool`,
  `SegmentationBrushToolConfig`, `BrushStrokeCommit`, `BrushTarget`,
  `buildMaskFabricObject`, `BuildMaskFabricObjectOptions`,
  `DEFAULT_MASK_FILL`, `AnnotationRawData`, and the canvas limits
  `MAX_MASK_CANVAS_SIDE`, `DEFAULT_MAX_MASK_CANVAS_PIXELS`, `MaskCanvasTooLargeError`
  and `BrushCapacityError`.
- **`@osdlabel/fabric-osd`**: the `'paint'` `OverlayMode`;
  `FabricOverlay.applyModeToObject(obj, readOnly)`, now the single authority for
  an object's interaction flags and needed by any host with a custom cell
  renderer; and `FabricOverlay.getImageSize()`.
- **`@osdlabel/validation`**: `MaskGeometrySchema`,
  `MaskRawAnnotationDataSchema`, the bounds `MAX_MASK_CELLS`,
  `MAX_MASK_COUNTS_LENGTH`, `MAX_IMAGE_DIMENSION`, `MAX_MASK_DOWNSAMPLE`, and
  `OsdAnnotationCrossFieldSchema`, the cross-field checks of
  `OsdAnnotationSchema` run alone on an entry as written, which `deserialize`
  runs before it decodes any mask.
- **`@osdlabel/geometry` and `@osdlabel/decoration`** learn masks: `area` is the
  exact `pixelCount`, `perimeter` and `length` are `0`, `centroid` and
  `boundingBox` come from the bounding box, and `createMeasurementProvider`
  anchors a mask's label at that centre and emits an area but no perimeter or
  length line. `getGeometryFromFabricObject` now declares its true return type,
  `VectorGeometry | null`, so it composes with `buildFabricObjectFromGeometry`.
- **`osdlabel`**: `createMaskAnnotation` + `CreateMaskAnnotationOptions`,
  `maskAnnotationFields` + `MaskAnnotationFields`,
  `buildSegmentationBrushConfig` + `BrushConfigAccessors` /
  `BrushConfigDispatchers`, `nextBrushRadius`, `BrushOptions`,
  `displayBudget` (the budget a `maxCanvasPixels` option means, as the
  renderer reads it), `DEFAULT_MAX_TOTAL_MASK_CELLS`, and `SerializeOptions` /
  `DeserializeOptions` / `ExportedAnnotation` for the new `maskCodec`,
  `maskCodecs`, `maxMaskCells` and `maxTotalMaskCells` options on
  `serialize` / `deserialize` (`serialize`'s `maxMaskCells` only lowers the
  cap it re-encodes under). `canAddAnnotation(status, type)` says
  whether a tool may add an annotation, which for the brush is no longer what
  `enabled` says (below). The selected-mask styling helpers `MaskTintState`,
  `swapMaskTints`, `MaskTintSwapHost` and `MaskSwapOutcome` are exported for a
  host rendering masks itself. Most of `@osdlabel/mask` and the mask types from
  `@osdlabel/annotation` are re-exported here too.
- **`@osdlabel/solid` and `@osdlabel/react`**: a `brushOptions` prop on
  `Annotator` and `AnnotatorProvider` (`maxCells`, `onCapacityExceeded`,
  `maskStyle`), plus `setBrushRadius`, `setBrushErasing`, and
  `adjustBrushRadius` actions.

## Which mask a stroke paints into is explicit

A paint stroke refines the selected mask in the active context and otherwise
creates one, which is then selected; the brush never guesses from where you
press. A **New mask** button beside Erase in both Toolbars
(`data-testid="brush-new-mask"`) and the `newMask` shortcut (default `n`, brush
only) deselect while keeping the brush, so the next stroke starts a separate
mask. The button is `aria-pressed` while the next stroke will create a mask and
disabled at the context's `maxCount`; the key does nothing there either, and is
ignored while a stroke is open (press it again after releasing). The cursor ring
is solid when the next stroke refines and dashed when it creates, sized in
screen pixels at every zoom, and on
a mask at a downsample above 1 it is drawn as the cells one dab sets. A capacity
failure on a refining stroke says "Start a separate mask with New mask (n)",
naming the bound key, when a new mask may still be added, in place of the
generic advice and after any other (the `maxDownsample` sentence stays);
otherwise it keeps the advice it had. For hosts: `canRefineSelectedMask` (the rule the button and the
constraints share), `SegmentationBrushToolConfig.peekTarget` with
`BrushTargetPreview`, `BrushConfigAccessors.getNewMaskShortcut` and
`canStartNewMask`, and on `MaskCapacityExceededError` an optional `advice`
argument, kept as `advice`, with `DEFAULT_ADVICE`, and an optional `cause`. A context's last allowed mask is now selected
before it is added, which fixes the Solid binding switching to the select tool
the moment that mask was painted.

## Coarsening a mask that outgrows the cap (opt-in)

A context can let a stroke coarsen its mask instead of refusing it at the
cell cap: `ToolConstraint.brush.maxDownsample` (`BrushContextOptions`, in
`@osdlabel/annotation-context`), a power of two, default 1. When a step would
pass the cap, the stroke's mask is halved by the provider's coarsen strategy
(`BrushOptions.coarsen`, default `majorityCoarsen`), its preview redrawn, and
the step painted again, up to `maxDownsample`. Past that the stroke is refused
as before, with a message naming `maxDownsample`. A strategy that throws, or
whose result is at the wrong downsample, on another image, outside the
source's box rounded out to the coarse grid, or refused by the buffer, refuses
the stroke the same way, once, with its error as the refusal's `cause` (a
re-gridded stroke that outgrows the canvas side and cannot coarsen back is
drawn from a display mip instead, and kept). The rest of the contract is
`verifyCoarsenStrategy`'s to check. So is a paint stroke whose coarsening would leave its
target empty (a sparse mask whose features are all smaller than a coarse
cell), which would otherwise delete the annotation. `BrushOptions.onCoarsen`
receives a `CoarsenEvent` (`annotationId`, `imageId`, `contextId`, `from`, `to`) after a
coarsened stroke is written. A custom strategy must meet the contract
`verifyCoarsenStrategy` checks. Changing either option never rebuilds the tool.
For a host building the tool's config directly:
`SegmentationBrushToolConfig.getMaxDownsample` / `getCoarsenStrategy`,
`BrushConfigAccessors.getMaxDownsample` / `getCoarsenStrategy` and
`BrushConfigDispatchers.onCoarsen`.

In Solid, a host passing a new `brushOptions` object, even with the same
`maxCells`, rebuilt the brush tool and dropped a stroke in progress, because
the hook's effect tracked the whole prop. It now compares `maxCells` by value,
as React's provider already did.

## Committing a stroke on a large mask is cheaper (#238)

A stroke that changes no cell commits nothing (`MaskBuffer.changeCount`). The
buffer finds its tight box per row with native `indexOf` / `lastIndexOf`, the
renderer and the brush preview fill pixels a 32-bit word at a time
(`MaskBuffer.copyRow`). A commit carries its live preview
(`BrushStrokeCommit.preview`: the `fill` its pixels are in, and `crop()`, which
copies them out of the preview's own `ImageData` when called, or gives `null`
if the engine refused the canvas). The committing cell seeds `MaskObjectCache`
from it (`seed`, through `BrushConfigDispatchers.seedMaskObject` and
`maskFabricObjectFromCanvas`), so its rebuild does not decode and re-rasterize
the mask. A `MaskObjectSeed` gives the object's size and builds it on demand,
so a seed in a tint the cell will not draw, or past its display budget, is
never cropped.

## The selected mask is told apart from the others

A mask has no handles to show when selected, and every mask renders in its
own tint (the recorded `fill`, else `DEFAULT_MASK_FILL` — the same for every
mask the brush paints), so nothing marked the one a refining stroke would paint
into. While a mask on the image is selected, both bindings now dim that image's
other masks to 40% of their opacity (`DEFAULT_UNSELECTED_MASK_OPACITY`). `brushOptions.maskStyle`
(`MaskStyle`) tunes it: `unselectedOpacity` sets the dimming (`1` turns it off)
and `selectedFill` recolours the selected mask, display only — the recorded
`fill` and everything exported are unchanged, and the brush's live preview
paints in that tint while refining. Dimming is a per-object opacity; recolouring
re-decodes only the two masks whose tint changed.

For hosts with their own cell renderer, `osdlabel` exports the pieces:
`maskOpacityFor`, `maskFillFor`, `applyMaskSelectionStyle`, `replaceMaskObject`
and `unselectedMaskOpacity`; `createFabricObjectFromRawData` takes an optional
`{ maskFill }` (`CreateFabricObjectOptions`); and `BrushConfigAccessors` gained
`getSelectedFill`. `osdlabel` also now exports `DeserializeSkip` (the element
type of `DeserializeResult.skipped`), `MAX_MASK_CELLS` from `@osdlabel/mask`,
and the mask bounds `MAX_MASK_COUNTS_LENGTH` and `MAX_IMAGE_DIMENSION` from
`@osdlabel/validation`.

## The default mask tint is fixed

Masks the Annotator writes carry no `fill`, so every one renders in the default
tint, `DEFAULT_MASK_FILL` (`rgba(33, 150, 243, 0.45)`). That makes the default
part of how saved documents look, and it is treated as fixed: changing it would
recolour every mask already saved. Recolour at display time with
`brushOptions.maskStyle`, or pass `fill` to `createMaskAnnotation` for masks you
create yourself.

## Hardening on the import path

`deserialize` now decodes every mask it is given, canonical ones included, and
bounds that work: `maxMaskCells` caps any one mask and `maxTotalMaskCells`
caps the document, charging each mask its decoded box's cells plus its run
count (`DEFAULT_MAX_TOTAL_MASK_CELLS` is 32 times the per-mask cap). Annotations are grouped into null-prototype maps, so a
crafted `imageId` can no longer reach `Object.prototype` — that last one fixes
behaviour that predates this change.

Rendering also isolates each annotation, so a mask that cannot be rebuilt
degrades alone instead of blanking its whole grid cell.

- **What each annotation declares is checked before any mask is decoded.**
  Decoding replaces a mask's geometry with one read off its pixels, so
  `deserialize` first runs the cross-field checks (a mask geometry has a mask
  payload and a vector geometry a Fabric one, a Fabric payload is the class
  that paints its geometry, the `toolType` draws the geometry) on the fields
  as the document writes them, with `OsdAnnotationCrossFieldSchema`, counting
  every payload that is not Fabric as a mask payload. A rectangle declared
  over a mask payload, canonical or a codec's, is refused with a message
  naming its geometry and the payload's format against `"fabric"`, rather
  than loaded as a mask; a document refused for a Fabric class, or a
  `toolType`, that does not match the declared geometry costs no decode; and
  such a refusal wins over a skipped mask, over a blown budget, and over a
  missing field in an earlier annotation. An entry without a string `id` is
  checked too, and named as having none. A mask payload's geometry, which
  decoding replaces, must be a mask geometry or be omitted: omitted, it
  counts as mask geometry, so its `toolType` must still draw a mask (the
  message then names the payload's format and says there is no geometry),
  and one that is present but is no geometry (`null`, a string,
  `{ type: 'Rectangle' }`) is refused with a message naming the payload's
  format, what the geometry is and the fix (give it type `"mask"`, or leave
  geometry out), rather than loaded as a mask under the brush. Any other
  field that is missing or of the wrong type is left to `OsdAnnotationSchema`,
  which checks every annotation whole once the masks are decoded. Invalid
  `maxMaskCells` or `maxTotalMaskCells` options are reported before any of
  this.
- **The run lengths are bounded by the box before they are decoded.** A
  payload for a one-pixel mask could carry tens of megabytes of varints and
  buy seconds of work under a cap of 1; it is now refused in constant time.
  The COCO decoders refuse fractional run lengths, counts that are not an
  array or a string, no runs at all for an image that has pixels, and a
  malformed `size`, each by name; a third-party codec's failure names the
  codec in `skipped[].reason`, and a payload that is not an object is
  reported as such. The encoders refuse an image wider or taller than
  `MAX_IMAGE_SIDE` (2^26), which the schema already refused on the way back
  in, and a box placed between pixels. A degenerate box encodes as the empty
  mask.
- **A mask that decodes under the cap can be refined under it.** The buffer
  rounded its allocation up to its growth chunk and so refused a mask the
  decoder had just admitted, which rendered but could not be painted into;
  the rounding now yields to the cap when the exact region fits.

## While painting

- **A mask count limit no longer locks the brush out of refining** (#154). At
  its limit the brush stays enabled while a mask it can refine is selected —
  one of the active context's masks on the current image — and every stroke
  refines that mask, wherever it lands. With nothing refinable selected it is
  disabled like any other tool at its limit. The
  selection is therefore an input to `computeConstraintStatus`, which takes
  it as a fourth argument; `ConstraintStatus.enabled` means "the tool can do
  something now", and `canAddAnnotation(status, type)` is the question the
  tools ask before adding.
- **A palm on a tablet does not paint.** OpenSeadragon keeps one contact list
  per pointer type, so a touch landing while a pen press was held was a fresh
  press to it, and the brush painted with the palm. A touch that lands while a
  pen or mouse press is held now reaches neither Fabric nor the tool. A press
  the platform cancels — palm rejection, a system gesture — is discarded
  rather than committed: iPadOS delivers a resting hand as a touch and cancels
  it a moment later, which left a dot in the mask. When the pencil lands
  before that cancel, the touch is taken as the palm and the pencil's stroke
  paints alone; so does the mouse's, beside a finger left on a touchscreen.
  A tool hears of a cancelled press through `AnnotationTool.onPointerCancel`,
  before the release that ends it; the brush discards the stroke there, so
  that release commits nothing. A chord —
  the primary button released while another is held — ends the press, since
  no release would otherwise be reported for it. And a release the overlay
  forwards on OpenSeadragon's behalf no longer passes through the tracker's
  own element, where it removed a live contact and turned the second finger
  into a phantom press.
- **Delete is ignored while a stroke is open** (press it again after
  releasing); deleting the mask being refined mid-stroke left the stroke
  nothing to commit into. The brush
  cancels on the `cancel` shortcut, not `polylineCancel` (both are Escape by
  default).
- **A mask is hit-tested by its pixels**, not its bounding box, so a click
  through a sparse mask reaches the shape beneath it.
- **An empty mask keeps its downsample.** An empty buffer, an empty raster
  read back dense, and an empty canonical payload all reported downsample 1
  whatever their grid (`emptySnapshot` now takes one). A coarsening stroke whose
  first dab overflowed twice, before any cell was set, threw.
- **A thin stroke near the cap is no longer refused for rounding.** The
  buffer rounds its allocation out to 64-cell chunks, and gave way to the cap
  only for the region being added, so a long stroke whose own box fitted was
  refused for the rows an earlier dab's rounding had added. Past the cap it
  now keeps just the set cells, and refuses only when they and the new region
  do not fit.
- **A preview the engine refuses to allocate is a capacity failure.** The
  RGBA preview is four bytes a pixel over a box larger than the buffer's, and
  an engine past its canvas limit throws a plain error that escaped into
  Fabric's dispatch; it is reported through `onCapacityExceeded` and the
  stroke is abandoned with the mask unchanged.
