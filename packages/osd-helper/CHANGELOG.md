# @osdlabel/osd-helper

## 0.26.0

### Minor Changes

- b4c7acd: Every viewer now draws its image with OpenSeadragon's canvas drawer instead of its WebGL drawer. There is nothing to change in your code.
  - **Large grids no longer lose cells.** The WebGL drawer keeps a WebGL context open for each viewer, and a browser allows only so many on a page (16 in Chrome), so in a 4x4 grid a further context blanked a cell for good. osdlabel's viewers now use none, which also leaves them all to the rest of your page.
  - **Faster on integrated graphics.** On a whole-slide image the WebGL drawer took about 40% longer per frame than canvas on Intel integrated graphics. On a discrete NVIDIA GPU it was 5-12% faster, so panning may be slightly slower there.
  - **Annotations line up with plain images as before.** OpenSeadragon's canvas drawer stretches a tile by one CSS pixel to hide seams, which would move the far edges of a plain image off its annotations. osdlabel turns that off for an image that is a single tile at every level.
  - **Rotation and flips look as before.** OpenSeadragon's canvas drawer can leave up to half of a tiled image blank when the view is rotated again after the cell was resized, for example by a window resize or a grid change. osdlabel corrects that.
  - **Tiled sources whose tiles do not overlap** (most IIIF servers) keep the stretch, because their seams are real. The far edge of each tile is drawn up to one screen pixel from an annotation placed on it, at any zoom. The error starts again at zero with each tile, stored annotations are unaffected, and so are DZIs with overlapping tiles.
  - **If you support iPads, check a tiled image on one:** zoom in past full size, rotate and pan. OpenSeadragon then draws through a second, larger canvas. It leaves that out on iOS because it can crash the browser there, but it does not recognize an iPad whose Safari identifies itself as a Mac, which is the normal setting. This has not been tried on a device.

  The setting is `drawer: 'canvas'` in `DEFAULT_VIEWER_OPTIONS` (`@osdlabel/osd-helper`). If you create your own viewer from those options, a `drawer` you put after them still wins; call the new `prepareViewer(viewer)` once after creating it, and again after `viewer.requestDrawer()`, to get both corrections above. Setting `OpenSeadragon.DEFAULT_SETTINGS.drawer` no longer has an effect on osdlabel's viewers.

### Patch Changes

- @osdlabel/annotation@0.26.0
- @osdlabel/viewer-api@0.26.0

## 0.25.0

### Minor Changes

- 88631ff: A raster segmentation brush that paints and erases mask annotations, a new `@osdlabel/mask` package, stricter import checks, and fixes to how shapes are edited and committed.

  The new `@osdlabel/mask` package holds a mask's pixel storage and its codecs. A mask is stored as a dense buffer over its painted bounding box only, and kept in annotation state in a canonical run-length encoding. `serialize(state, { maskCodec })` re-encodes masks for export and `deserialize(doc, { maskCodecs })` reads them back; the built-in COCO RLE codecs are checked byte for byte against `pycocotools` output. Several changes below can break a host upgrading from 0.24.0, at runtime or at compile time: read the first two groups before upgrading.

  **Breaking at runtime.**
  - `deserialize` returns null-prototype maps: `byImage` and each per-image map are `Object.create(null)`, so a crafted `imageId` cannot reach `Object.prototype`. `byImage.hasOwnProperty(id)` throws; use `Object.hasOwn(byImage, id)` or `id in byImage`.
  - `deserialize` rejects an annotation whose Fabric payload is not the class that paints its geometry: `Rect` for a rectangle, `Circle` for a circle or a point, `Line`, `Polyline` and `Polygon` for the others, compared regardless of case. It throws `SerializationError` and loads nothing, for example `Validation failed: Annotation "a1" has rectangle geometry, but its rawAnnotationData is a Fabric Circle, not a Rect`. Only the kind is compared: a payload of the right class placed elsewhere than its geometry still loads as saved. The check is part of `OsdAnnotationSchema` in `@osdlabel/validation`, which `deserialize` uses, so a host that runs `v.parse(OsdAnnotationSchema, …)` itself gets the same rejection.
  - `deserialize` rejects an annotation whose `toolType` does not draw its geometry: the tool of the same name for a rectangle, circle, line or point, `polyline` or `freeHandPath` for a polyline or a polygon, and `segmentationBrush` for a mask. For example `Validation failed: Annotation "a1" has rectangle geometry, but its toolType is "line", not "rectangle"`. Every document a release has exported still loads, since these are the pairings every release has saved; a host that built annotations with `createAnnotationFromGeometry` and another pairing must correct their `toolType`. This check is also part of `OsdAnnotationSchema`, so it applies to a host's own `v.parse(OsdAnnotationSchema, …)` too. `loadAnnotations` and `initialAnnotations` check neither pairing, so pass outside data through `deserialize` first.
  - A mask whose pixels cannot be decoded (corrupt counts, a box its runs do not fill, more cells than `maxMaskCells`) does not fail the import: `deserialize` leaves it out of `byImage` and lists it in `DeserializeResult.skipped` as `{ id, reason }`, where `id` is `null` when the entry had no string id. `skipped` is empty on a clean load. **A host that ignores `skipped` loses those masks without notice, and loses them for good if it then saves over the document.** Schema violations, a mask in a format none of `maskCodecs` reads, a document over its decode budget, and a geometry that disagrees with its payload or its `toolType` still throw; that last check runs on every entry before any mask is decoded, so it wins over a skip.
  - 0.24.0 and earlier cannot open a document that holds a mask. Their `deserialize` validates the whole array at once and knows neither `toolType: 'segmentationBrush'`, nor `geometry.type: 'mask'`, nor a payload `format` other than `'fabric'`, so one mask makes it throw `SerializationError` and the document's vector annotations are lost with it. Once users have saved masks, a host cannot roll back. Export without masks if an older reader must open the file.
  - With the rectangle, circle or line tool, a shape smaller than `MIN_SHAPE_SCREEN_PX` (3 screen pixels) on release is discarded: a rectangle whose shorter side, a circle whose diameter, or a line whose length is under it. A polyline or polygon, from the polyline or free-hand tool, whose points all lie within 3 screen pixels of each other is discarded when finished. The point tool is unchanged. Zoom in to draw something smaller.
  - The select tool's handles keep rectangles and circles describable by their geometry. A rectangle's side handles only resize, with or without Shift; its corners are unchanged. A circle has four corner handles that always scale it uniformly, and the rotation handle. Lines, polylines and polygons keep Fabric's handles, shear included. A multi-selection has corner and rotation handles only, scales uniformly whatever the modifier, and cannot be skewed. Controls a host customised through Fabric's `createControls` are kept, apart from the handlers the library constrains. The handles are installed on the object when it is built, by the rectangle and circle tools and by `buildFabricObjectFromGeometry` and `createFabricObjectFromRawData`, so a host that builds objects with those helpers gets them too.
  - An edit can rewrite an annotation's Fabric data. When `processObjectModified` commits a skewed rectangle, circle or point, a circle scaled differently along its two axes, or a point scaled at all, it stores the geometry read back as before (a circle's radius is `radius × max(scaleX, scaleY)`) and replaces `rawAnnotationData` with data that paints exactly that geometry, in the same style and with the host's custom properties; a point's dot is redrawn unscaled at the radius it was saved with. This also applies to data saved by 0.24.0 and earlier: loading does not change it, but its first edit snaps the shape on screen to its geometry. There is no migration helper.
  - Editing a multi-selection (drag-box or Shift+click with the select tool) is committed: each member is saved where it is painted, in one `UPDATE_ANNOTATIONS`, and the selection stays selected. While several annotations are selected, `selectedAnnotationId` is `null`; 0.24.0 named the one Shift+clicked last. Masks never join a multi-selection.
  - `FabricOverlay.setMode('annotation')` sets `canvas.selection` to `false` on every entry, where 0.24.0 set it to `true`; `SelectTool` turns it on while it is active. So dragging a drawing tool across annotations selects nothing. A host driving the overlay without the library's tools sets `overlay.canvas.selection = true` after each `setMode('annotation')` if it wants drag-box selection.
  - Both bindings commit an edit a microtask after Fabric's `object:modified`, through the shared `enableObjectModifiedCommits`. In 0.24.0 the Solid binding committed a drag of a single annotation twice; it now commits once, as React does.
  - `BaseTool.onKeyDown` claims Delete and Backspace only when it deleted a Fabric object. Otherwise the key reaches the host's keyboard map, which deletes `UIState.selectedAnnotationId`; 0.24.0 always swallowed it while a tool was active.
  - A touch or pen gesture the system cancels (`pointercancel`: palm rejection, an edge swipe, a system dialog) is reverted instead of left half-done, and nothing is committed. A moved, resized or rotated shape, or a dragged polygon vertex, goes back to where the press found it. The rectangle, circle, line, point and free-hand tools drop the shape being drawn, and the brush drops the whole stroke, leaving the mask as it was. The polyline tool removes only the vertex the cancelled press placed and keeps the rest of the path, dropping the path only when that was its only vertex. A host tool that extends `BaseTool` has its `cancel()` called on a cancelled press, unless it overrides `onPointerCancel`.

  **Breaking for TypeScript.**
  - `Geometry` gained `MaskGeometry`, and `GeometryType` gained `'mask'`: an exhaustive `switch` or a `Record<GeometryType, T>` needs a new case or entry.
  - `ToolType` gained `'segmentationBrush'`: `ConstraintStatus` and every `Record<ToolType, T>` need an entry. Prefer `computeConstraintStatus` to building a `ConstraintStatus` by hand.
  - `FabricFields.rawAnnotationData` is now `AnnotationRawData`, `FabricRawAnnotationData | MaskRawAnnotationData`. Narrow on `format` before reading `fabricVersion`, passing it to `deserializeFabricObject` or treating `data` as a Fabric object. `OsdFieldsSchema.rawAnnotationData` is a variant over both, so `v.InferOutput<typeof OsdAnnotationSchema>` widens with it.
  - `OsdAnnotationSchema` is now `v.pipe(v.intersect([BaseAnnotationSchema, OsdFieldsSchema]), …)` with the cross-field checks, a `SchemaWithPipe` rather than an `IntersectSchema`. Its `type` and `options` read as before, but it no longer type-checks where a `v.IntersectSchema` is expected, and its issue type gains `CheckIssue`. Code that needs the plain intersect builds it from `BaseAnnotationSchema` and `OsdFieldsSchema`, without the cross-field checks.
  - `UIState` gained `brushRadius` and `brushErasing`. Build one with `createInitialUIState()` and spread overrides.
  - `KeyboardShortcutMap` gained `segmentationBrushTool` (default `b`), `increaseBrushRadius` (`]`), `decreaseBrushRadius` (`[`) and `newMask` (`n`). A complete literal needs the four; spread `DEFAULT_KEYBOARD_SHORTCUTS` instead. The bracket defaults are also `increaseGridRows` / `decreaseGridRows`: the brush claims them while it is the active tool, so rebind either side to keep grid-row keys available then.
  - `AnnotationAction` gained `UPDATE_ANNOTATIONS`, and `UIAction` gained `SET_BRUSH_RADIUS` and `SET_BRUSH_ERASING`: an exhaustive `switch` with a `never` check needs the new cases.
  - `DeserializeResult` gained the required `skipped`, so a hand-built `DeserializeResult` (a mock, a wrapper) needs it.
  - `useAnnotator()`'s value (`AnnotatorContextValue`) gained a required `brushOptions`, in both bindings, so a mocked context typed as `ReturnType<typeof useAnnotator>` needs it.
  - `OverlayMode` gained `'paint'`, in which Fabric receives pointer input but every object is inert.
  - `buildFabricObjectFromGeometry` and `createAnnotationFromGeometry` take `VectorGeometry` (`Exclude<Geometry, MaskGeometry>`), since a mask's pixels are not in its geometry; build masks with `createMaskAnnotation` and `buildMaskFabricObject`. Called from JavaScript with a mask, they throw a `TypeError` naming those helpers.
  - Both bindings' `useAnnotationTool` (and so `ViewerCell`) and `enableLiveDecorationUpdates` subscribe to `FabricOverlay.onPointerCancel`, so a `FabricOverlay` test double given to them needs that method, returning an unsubscribe function.

  **The saved mask format.**
  - A mask annotation has `toolType: 'segmentationBrush'`, `MaskGeometry` (`origin`, `width`, `height` and an exact `pixelCount`, all in image pixels, and an optional `downsample`) and a payload with `format: 'osdlabel-mask'` (`MASK_RAW_FORMAT`): its box and the image size in image pixels, base64 LEB128 run lengths over the box's cells, and optionally `downsample` and `fill`.
  - `downsample` is a power of two from 1 to 2^16 (`MAX_MASK_DOWNSAMPLE`); each cell stands for a `d`×`d` block of image pixels, clipped at the image's right and bottom edges. 1 is never written, so a full-resolution payload omits it.
  - A mask holds at most 64 Mi (67,108,864) cells. That is the format's cap, not a default a host can raise: `MAX_MASK_CELLS` in `@osdlabel/mask`, with a copy of the same name and value in `@osdlabel/validation`. Readers enforce it, and `encodeCanonical`, `createMaskAnnotation` and `maskAnnotationFields` throw `MaskCapacityExceededError` past it, so the library never writes a mask a reader would refuse. `deserialize`'s `maxMaskCells` and `brushOptions.maxCells` can only lower it. Both count cells, not image pixels.
  - `deserialize` decodes every mask and recomputes its geometry from its pixels. `maxTotalMaskCells` bounds the whole document, charging each mask its box's cells plus its run count; the default, `DEFAULT_MAX_TOTAL_MASK_CELLS`, is 32 times the per-mask cap and sized for real documents, not hostile ones, so set it explicitly when loading documents you did not produce.
  - `serialize(state)` keeps the canonical encoding, which round-trips exactly. `serialize(state, { maskCodec })` returns `ExportedAnnotation`s; a codec that fails throws a `SerializationError` whose `cause` is the codec's error, and a codec receives a downsampled mask only if it sets `encodesDownsampled: true`. `SerializeOptions.maxMaskCells` caps the cells of a mask that re-encoding will decode, and a larger mask fails the export with a `SerializationError`; it defaults to `MAX_MASK_CELLS`, which no mask in state exceeds. On import, a COCO payload decodes at the `downsample` of the annotation's mask geometry, or at full resolution when `geometry` is omitted.
  - The COCO codecs (`cocoRleCodec`, `cocoRleUncompressedCodec`) refuse an export of more than `MAX_COCO_RUNS` runs with `CocoRunLimitExceededError`, and bound the paths that hold runs in an array at `MAX_COCO_ARRAY_RUNS`. `isCocoInteropSafe` says whether `pycocotools` reads a mask back correctly; every mask on an image of at most `COCO_MAX_INTEROP_IMAGE_PIXELS` (2^29) pixels is safe.
  - Masks the annotator writes carry no `fill`, so they render in `DEFAULT_MASK_FILL` (`rgba(33, 150, 243, 0.45)`), which is therefore fixed. Recolour at display time with `brushOptions.maskStyle`, or pass `fill` to `createMaskAnnotation`.

  **The segmentation brush.**
  - It is available in a context that lists `{ type: 'segmentationBrush' }` in its `tools`, like any other tool, and counts against that entry's `maxCount`. Its shortcut is `b`.
  - While it is active, the Toolbar of both bindings shows a radius slider (`brush-radius`, 1 to 512 image pixels, `MIN_BRUSH_RADIUS` / `MAX_BRUSH_RADIUS`, default `DEFAULT_BRUSH_RADIUS` 12), an Erase toggle (`brush-eraser`) and a New mask button (`brush-new-mask`). `]` and `[` resize the brush, and holding Alt erases for the stroke.
  - A stroke refines the selected mask when it is one of the active context's masks on the current image (`canRefineSelectedMask`), and otherwise creates a mask and selects it; where the stroke lands does not matter. New mask, or `n`, deselects so that the next stroke starts a separate mask; it is disabled at the context's `maxCount`. The cursor ring is solid when the next stroke refines and dashed when it creates.
  - At its `maxCount` the brush stays enabled while a mask it can refine is selected. `computeConstraintStatus` takes the selected annotation as an optional fourth argument for this, `ConstraintStatus.enabled` means the tool can do something now, and `canAddAnnotation(status, type)` says whether it may add an annotation.
  - While a stroke is open, Delete, Backspace and `n` are ignored; the `cancel` shortcut (Escape) abandons the stroke.
  - A stroke that would take a mask past its cell cap is refused and reported to `brushOptions.onCapacityExceeded` as a `BrushCapacityError`. A context can instead let the stroke coarsen the mask, halving its resolution up to `ToolConstraint.brush.maxDownsample` (default 1, a power of two), with `BrushOptions.coarsen` (default `majorityCoarsen`; check a custom one with `verifyCoarsenStrategy`) and `BrushOptions.onCoarsen`, which receives a `CoarsenEvent`. A new mask always starts at full resolution, and a stroke on a coarse mask re-grids it finer, without loss, when the view shows finer and the finer box fits.
  - A mask larger than the display budget, `DEFAULT_MAX_MASK_CANVAS_PIXELS` (16 Mi canvas pixels), or wider or taller than `MAX_MASK_CANVAS_SIDE` (32,767), is drawn from a display mip, halved by `majorityCoarsen` until it fits; the stored mask is unchanged. The brush's live preview is drawn at the same level the committed mask will be. `brushOptions.maxCanvasPixels` moves the budget. Only when no mip fits is the mask refused with `MaskCanvasTooLargeError`, and a mip that keeps none of a mask's cells is reported as `MaskDisplayMipEmptyError`; a renderer refusal reaches `onAnnotationRenderError` while the other annotations render.
  - While a mask on an image is selected, both bindings dim that image's other masks to 40% of their opacity (`DEFAULT_UNSELECTED_MASK_OPACITY`). `brushOptions.maskStyle` sets `unselectedOpacity` (`1` turns dimming off) and `selectedFill`, a display-only tint for the selected mask.
  - A mask is hit-tested by its pixels, so a click through a gap in it reaches the shape beneath. It has no handles: painting is the only way to change it.
  - `@osdlabel/geometry` and `@osdlabel/decoration` handle masks: `area` is the exact `pixelCount`, `perimeter` and `length` are 0, `centroid` and `boundingBox` come from the box, and `createMeasurementProvider` labels a mask with its area only.

  **New API.**
  - `@osdlabel/mask` (new): the buffer (`MaskBuffer`, `BoundedDenseMaskBuffer`, `BoundedDenseMaskBufferOptions`, `MaskSnapshot`, `MaskRegion`, `MaskCellBox`, `emptySnapshot`, `snapshotPixelCount`, `snapshotCellCount`, `stampCircle`, `strokeSegment`, `MaskCapacityExceededError` with its static `DEFAULT_ADVICE`, `MAX_MASK_CELLS`); the read-only raster view (`MaskRaster`, `MaskRasterInput`, `MaskSpanVisitor`, `MaskLevel0SpanVisitor`, `denseRaster`, `runRaster`, `asMaskRaster`, `isMaskRaster`, `toDenseSnapshot`, `rasterToRuns`, `rasterPixelCount`, `forEachCheckedSpan`, `forEachLevel0Span`, `decodeCanonicalRaster`); downsampling (`MAX_MASK_DOWNSAMPLE`, `assertMaskDownsample`, `isMaskDownsample`, `maskDownsampleOf`, `maskGridSize`, `snapshotImageBox`, `upsampleSnapshot`, `MaskBoxFields`, `majorityCoarsen`, `CoarsenStrategy`, `verifyCoarsenStrategy`, `refineRaster`); the codec contract (`MaskCodec`, `MaskDecodeOptions`, `MaskCodecRegistry`, `createMaskCodecRegistry`); the canonical codec (`canonicalMaskCodec`, `CanonicalMaskData`, `CANONICAL_MASK_FORMAT`, `encodeCanonical`, `decodeCanonical`, `toRuns`, `fromRuns`); COCO (`cocoRleCodec`, `cocoRleUncompressedCodec`, `COCO_RLE_FORMAT`, `COCO_RLE_UNCOMPRESSED_FORMAT`, `CocoRleSegmentation`, `CocoRleUncompressedSegmentation`, `CocoRunLimitExceededError`, `MAX_COCO_RUNS`, `MAX_COCO_ARRAY_RUNS`, `countCocoRuns`, `snapshotToCocoCounts`, `cocoCountsToSnapshot`, `encodeCocoCountsString`, `decodeCocoCountsString`, `cocoBbox`, `cocoArea`, `isCocoInteropSafe`, `COCO_MAX_INTEROP_IMAGE_PIXELS`); and decode guards for third-party codecs (`assertDecodableArea`, `assertDecodableCount`, `assertDecodableOrigin`, `assertBoxInsideImage`, `assertCountableImage`, `MAX_IMAGE_SIDE` = 2^26).
  - `@osdlabel/annotation`: `MaskGeometry`, `VectorGeometry`, `MASK_RAW_FORMAT`, `MaskRawData`, `MaskRawAnnotationData`.
  - `@osdlabel/annotation-context`: `BrushContextOptions`, as `ToolConstraint.brush`.
  - `@osdlabel/viewer-api`: `MIN_BRUSH_RADIUS`, `MAX_BRUSH_RADIUS`, `DEFAULT_BRUSH_RADIUS`.
  - `@osdlabel/validation`: `MaskGeometrySchema`, `MaskRawAnnotationDataSchema`, `OsdAnnotationCrossFieldSchema` (the cross-field checks of `OsdAnnotationSchema` alone, on an entry as written), and the bounds `MAX_MASK_CELLS`, `MAX_MASK_COUNTS_LENGTH`, `MAX_IMAGE_DIMENSION`, `MAX_MASK_DOWNSAMPLE`.
  - `@osdlabel/fabric-annotations`: `SegmentationBrushTool`, `SegmentationBrushToolConfig`, `BrushStrokeCommit`, `BrushTarget`, `BrushTargetPreview`, `buildMaskFabricObject`, `BuildMaskFabricObjectOptions`, `maskFabricObjectFromCanvas`, `DEFAULT_MASK_FILL`, `AnnotationRawData`, `MAX_MASK_CANVAS_SIDE`, `DEFAULT_MAX_MASK_CANVAS_PIXELS`, `MaskCanvasTooLargeError`, `MaskDisplayMipEmptyError`, `BrushCapacityError`; `createFabricObjectFromRawData` takes `CreateFabricObjectOptions` (`maskFill`, `maxCanvasPixels`). For shape editing: `applyShapeControls(object, geometryType)`, which installs the constrained handles on an object built some other way (with `deserializeFabricObject`, say); `MIN_SHAPE_SCREEN_PX`; `ShapeTool.previewScreenSize(preview)`, which a host's own `ShapeTool` subclass overrides to get the minimum (the base returns `Infinity`, keeping every gesture); `BaseTool.screenDistance(a, b)` and `BaseTool.isSmallerOnScreenThan(points, minimum)`; `isGroupSelection`, `configureGroupSelection`, `dissolveGroupSelection`, `reselectWhenAdded`. `getGeometryFromFabricObject` returns `VectorGeometry | null`. `AnnotationTool` gains an optional `onPointerCancel(event, pressSeq)`, which `BaseTool` implements by calling `cancel()`, and `PolyVertexEditor` gains `onPointerCancel()`.
  - `@osdlabel/fabric-osd`: `FabricOverlay.onPointerCancel(callback)` with `PointerCancelCallback`, which reports a cancelled press with its press sequence before the release that ends Fabric's gesture; `FabricOverlay.applyModeToObject(obj, readOnly)`, which sets an object's interaction flags for the current mode, for hosts with their own cell renderer; and `FabricOverlay.getImageSize()`.
  - `osdlabel`: masks (`createMaskAnnotation`, `CreateMaskAnnotationOptions`, `maskAnnotationFields`, `MaskAnnotationFields`); serialization (`SerializeOptions`, `DeserializeOptions`, `ExportedAnnotation`, `DeserializeSkip`, `DEFAULT_MAX_TOTAL_MASK_CELLS`, and a `cause` option on `SerializationError`); the brush (`BrushOptions`, `MaskStyle`, `CoarsenEvent`, `buildSegmentationBrushConfig`, `BrushConfigAccessors`, `BrushConfigDispatchers`, `nextBrushRadius`, `displayBudget`, `MaskObjectCache`, `MaskObjectSeed`, `CreateAnnotationToolOptions.segmentationBrush`); constraints (`canAddAnnotation`, `canRefineSelectedMask`); selected-mask styling for hosts with their own renderer (`DEFAULT_UNSELECTED_MASK_OPACITY`, `unselectedMaskOpacity`, `maskOpacityFor`, `maskFillFor`, `applyMaskSelectionStyle`, `replaceMaskObject`, `selectedMaskOn`, `desiredMaskTint`, `planMaskTintSwaps`, `swapMaskTints`, `MaskTintOverride`, `MaskTintState`, `MaskTintSwapHost`, `MaskSwapOutcome`); and edit commits (`enableObjectModifiedCommits`, `ObjectModifiedCommitOptions`, `processGroupModified`, `ObjectModifiedPatch`, `ObjectModifiedUpdate`, `AnnotationPatch`, `AnnotationUpdate`). It also re-exports the new exports of the lower packages: those of `@osdlabel/annotation`, `@osdlabel/annotation-context`, `@osdlabel/viewer-api` and `@osdlabel/fabric-annotations` (the brush, mask rendering, shape editing and group selection) in full, `PointerCancelCallback`, `MaskGeometrySchema`, `MaskRawAnnotationDataSchema`, `MAX_IMAGE_DIMENSION` and `MAX_MASK_COUNTS_LENGTH` from `@osdlabel/validation` (its `MAX_MASK_CELLS` and `MAX_MASK_DOWNSAMPLE` are the `@osdlabel/mask` constants, of the same values), and most of `@osdlabel/mask`. These `@osdlabel/mask` exports are available only from `@osdlabel/mask` itself: the run and span helpers (`toRuns`, `fromRuns`, `runRaster`, `rasterToRuns`, `rasterPixelCount`, `asMaskRaster`, `forEachCheckedSpan`, `forEachLevel0Span`, `MaskCellBox`, `MaskLevel0SpanVisitor`), the COCO counts helpers (`countCocoRuns`, `snapshotToCocoCounts`, `cocoCountsToSnapshot`, `encodeCocoCountsString`, `decodeCocoCountsString`), `MaskBoxFields`, `assertMaskDownsample`, `maskDownsampleOf`, and the decode guards (`assertDecodableArea`, `assertDecodableCount`, `assertDecodableOrigin`, `assertBoxInsideImage`, `assertCountableImage`, `MAX_IMAGE_SIDE`).
  - `@osdlabel/solid` and `@osdlabel/react` re-export everything `osdlabel` exports, and add a `brushOptions` prop on `Annotator` and `AnnotatorProvider` (`maxCells`, `maxCanvasPixels`, `onCapacityExceeded`, `maskStyle`, `coarsen`, `onCoarsen`) and the actions `updateAnnotations(imageId, updates)`, `setBrushRadius`, `adjustBrushRadius` and `setBrushErasing`. `useAnnotationTool` takes an optional fourth argument, `{ seedMaskObject }`; Solid's `createConstraintStatus` takes an optional `selectedAnnotationId` accessor; React's `createActions` reads `brushRadius` from `getUIState` when present.

  **Fixes.**
  - Labels and measurements follow a line, polyline or polygon while it is sheared (Shift on a side handle): `enableLiveDecorationUpdates` listens for `object:skewing`.
  - Deleting a vertex in vertex-edit mode leaves the other vertices where they were, also when the deleted one bounded the shape's box. Delete and Backspace wait for the pointer to be released, so they no longer delete a vertex mid-drag and move another.
  - A click on an edge-insert handle adds the vertex at the edge's midpoint and commits it.
  - Every `FabricOverlay.onDoubleClick` subscriber is notified even when one throws, and the first error is rethrown once all have run; 0.24.0 stopped at the subscriber that threw.
  - Lifting the finger that started a gesture ends and saves it, even while another finger is down. A pointer that goes down during a gesture starts nothing until it is lifted and pressed again, so there is no two-finger pinch in annotation mode. A touch that lands while a pen or mouse press is held reaches neither Fabric nor the tool; a pen or the mouse pressed during a finger's gesture takes the finger for a resting hand, cancels its gesture and draws.
  - A finger or pen put down while the mouse pans (Ctrl/Cmd held) is ignored until lifted, and the pan goes on. A pan whose release the system swallowed ends once the browser takes back pointer capture, or when the mouse or a hovering pen moves over the image with no button held.
  - A chord (the primary button released while another is held) ends the press, and a release the overlay forwards for OpenSeadragon no longer creates a phantom press for a second finger.

### Patch Changes

- Updated dependencies [88631ff]
  - @osdlabel/annotation@0.25.0
  - @osdlabel/viewer-api@0.25.0

## 0.24.0

### Patch Changes

- @osdlabel/annotation@0.24.0
- @osdlabel/viewer-api@0.24.0

## 0.23.0

### Patch Changes

- @osdlabel/annotation@0.23.0
- @osdlabel/viewer-api@0.23.0

## 0.22.0

### Patch Changes

- Updated dependencies [83ad4d4]
  - @osdlabel/annotation@0.22.0
  - @osdlabel/viewer-api@0.22.0

## 0.21.0

### Minor Changes

- b829f81: `ImageSource.tileSource` accepts any tile source OpenSeadragon's `viewer.open()` takes, not just a URL. That covers an options object (IIIF, Zoomify, TMS, `{ type: 'image', url, buildPyramid: false }`), an inline DZI descriptor or a `TileSource` instance (#83).

  The new `TileSourceSpec` type (`string | object`) is exported from `@osdlabel/viewer-api` and `osdlabel`. `openImage` gives OpenSeadragon a copy of a plain options object, and of a TiledImage options wrapper's plain `tileSource`, since OpenSeadragon writes into the tile source it opens, and passes anything else, such as a `TileSource` instance, as is. The new `isSameTileSource` in `@osdlabel/osd-helper` compares plain objects by value, and functions and class instances by identity. Both bindings use it to decide whether a cell's image changed, so re-creating an equal object does not reload the image.

  This also fixes a SolidJS cell reloading its image the first time a new `ImageSource` arrived with the same URL.

### Patch Changes

- Updated dependencies [b829f81]
  - @osdlabel/viewer-api@0.21.0
  - @osdlabel/annotation@0.21.0

## 0.20.0

### Patch Changes

- @osdlabel/annotation@0.20.0
- @osdlabel/viewer-api@0.20.0

## 0.19.2

### Patch Changes

- @osdlabel/annotation@0.19.2
- @osdlabel/viewer-api@0.19.2

## 0.19.1

### Patch Changes

- @osdlabel/annotation@0.19.1
- @osdlabel/viewer-api@0.19.1

## 0.19.0

### Patch Changes

- @osdlabel/annotation@0.19.0
- @osdlabel/viewer-api@0.19.0

## 0.18.0

### Patch Changes

- @osdlabel/annotation@0.18.0
- @osdlabel/viewer-api@0.18.0

## 0.17.0

### Patch Changes

- @osdlabel/annotation@0.17.0
- @osdlabel/viewer-api@0.17.0

## 0.16.0

### Patch Changes

- @osdlabel/annotation@0.16.0
- @osdlabel/viewer-api@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [68d3ddf]
  - @osdlabel/annotation@0.15.0
  - @osdlabel/viewer-api@0.15.0

## 0.14.0

### Patch Changes

- @osdlabel/annotation@0.14.0
- @osdlabel/viewer-api@0.14.0

## 0.13.0

### Minor Changes

- 9b7b6a3: Add cell-anchored ("HUD") decorations (#185).

  `TextDecoration` and `DomDecoration` gain an optional `anchorSpace: 'image' | 'cell'`. The new `'cell'` space expresses `anchor` as a fraction of the cell's own size (`{x:0,y:0}` top-left, `{x:1,y:1}` bottom-right) instead of image pixels, so the decoration stays fixed in the cell's viewport through pan, zoom, rotate, and flip — ideal for a fixed readout in a corner of the view. `offset` and `placement` apply identically in both spaces.

  `TextPlacement` grows three corner values (`'top-right'`, `'bottom-left'`, `'bottom-right'`), for nine placements total, usable with either `anchorSpace`.

  Additive and backward-compatible: `anchorSpace` defaults to `'image'`, matching all existing decorations unchanged.

### Patch Changes

- Updated dependencies [9b7b6a3]
  - @osdlabel/annotation@0.13.0
  - @osdlabel/viewer-api@0.13.0

## 0.12.0

### Patch Changes

- @osdlabel/annotation@0.12.0
- @osdlabel/viewer-api@0.12.0

## 0.11.1

### Patch Changes

- @osdlabel/annotation@0.11.1
- @osdlabel/viewer-api@0.11.1

## 0.11.0

### Patch Changes

- @osdlabel/annotation@0.11.0
- @osdlabel/viewer-api@0.11.0

## 0.10.1

### Patch Changes

- @osdlabel/annotation@0.10.1
- @osdlabel/viewer-api@0.10.1

## 0.10.0

### Patch Changes

- Updated dependencies [b030137]
  - @osdlabel/annotation@0.10.0
  - @osdlabel/viewer-api@0.10.0

## 0.9.0

### Patch Changes

- @osdlabel/annotation@0.9.0
- @osdlabel/viewer-api@0.9.0

## 0.8.1

### Patch Changes

- @osdlabel/annotation@0.8.1
- @osdlabel/viewer-api@0.8.1

## 0.8.0

### Patch Changes

- @osdlabel/annotation@0.8.0
- @osdlabel/viewer-api@0.8.0

## 0.7.2

### Patch Changes

- 1e74977: Fix viewer zoom: the fitted view is reachable again, and a click no longer zooms

  The viewer cells configured OpenSeadragon with an absolute `minZoomLevel: 0.5`.
  Home zoom (the "fit the image" zoom) is `imageAspect / containerAspect` whenever
  the image is taller than its cell, which is often well below `0.5`, so OSD's
  `applyConstraints()` — which runs on every mouse-up — snapped the view in and
  then refused to zoom back out far enough to fit the image again. The floor is now
  `minZoomImageRatio: 0.5`, which is relative to home zoom.

  Plain clicks also zoomed in 2x via OSD's default `clickToZoom`. Clicking a cell
  now leaves the view where it is; double-click and the scroll wheel still zoom.

  Both defaults now live in the new `DEFAULT_VIEWER_OPTIONS` export from
  `@osdlabel/osd-helper`, shared by the SolidJS and React viewer cells.
  - @osdlabel/annotation@0.7.2
  - @osdlabel/viewer-api@0.7.2

## 0.7.1

### Patch Changes

- Updated dependencies [ee551bd]
  - @osdlabel/annotation@0.7.1
  - @osdlabel/viewer-api@0.7.1

## 0.7.0

### Patch Changes

- Updated dependencies [49b5003]
  - @osdlabel/viewer-api@0.7.0
  - @osdlabel/annotation@0.7.0

## 0.6.0

### Patch Changes

- Updated dependencies [3912c83]
  - @osdlabel/viewer-api@0.6.0
  - @osdlabel/annotation@0.6.0

## 0.5.0

### Patch Changes

- @osdlabel/annotation@0.5.0
- @osdlabel/viewer-api@0.5.0

## 0.4.0

### Patch Changes

- 6fb9f49: Widen the published `fabric` and `openseadragon` peer ranges from exact pins to caret ranges (`fabric: ^7.4.0`, `openseadragon: ^5.0.1`) to reduce install friction in monorepos and shared-install setups. The `fabric` floor stays at 7.4.0 to exclude the <7.4 CVE. Dev/workspace installs remain pinned to exact versions via the default pnpm catalog; the ranges are sourced from a new named `peers` catalog used only in `peerDependencies`.
  - @osdlabel/annotation@0.4.0
  - @osdlabel/viewer-api@0.4.0

## 0.3.0

### Minor Changes

- dea4e63: Add a `customControl` overlay mode that forwards mouse click/drag input to a registered handler instead of OpenSeadragon or the Fabric annotation layer.
  - `FabricOverlay` gains the `customControl` mode, a `CustomControlHandler` contract, and `setCustomControlHandler()`. A `setMode` no-op guard prevents redundant re-applies from clobbering an in-progress gesture.
  - New framework-agnostic `createDragValueControl()` helper maps drag distance onto a clamped numeric value, reusable for any drag-driven viewer function.
  - New `UIState.activeViewerControl` (`ViewerControlId`) field, mutually exclusive with `activeTool`, drives the mode via the single existing mode-authority effect in both the SolidJS and React `useAnnotationTool` hooks.
  - `ViewControls` (Solid + React) gains a drag-to-adjust-exposure toggle button as the first use case.

### Patch Changes

- Updated dependencies [dea4e63]
  - @osdlabel/annotation@0.3.0
  - @osdlabel/viewer-api@0.3.0

## 0.2.2

### Patch Changes

- @osdlabel/annotation@0.2.2
- @osdlabel/viewer-api@0.2.2

## 0.2.1

### Patch Changes

- df01e5a: Add and expand per-package README files so each package shows relevant
  documentation on its npm page, and refresh the root README to cover decorations,
  measurements, view controls, and the full package layout.

  Also drop the unused `@osdlabel/validation` dependency and `valibot` peer
  dependency from `@osdlabel/fabric-osd` — neither is referenced by the package,
  so consumers no longer need to install `valibot` to use it.

- Updated dependencies [df01e5a]
  - @osdlabel/annotation@0.2.1
  - @osdlabel/viewer-api@0.2.1

## 0.2.0

### Minor Changes

- 2acbf8a: Add DOM decorations: framework-rendered rich annotation decorations.

  A new `DomDecoration` variant joins the `Decoration` union (alongside text and
  line). It exposes a positioned `<div>` root whose screen position and transforms
  are managed entirely by the Fabric/OSD `DecorationLayer`, while a UI framework
  renders an arbitrary component tree into it via its native portal — so the
  rendered tree shares the host app's context (state, theme, hooks). This enables
  interactive popovers, mini-forms, and charts attached to annotations.
  - `@osdlabel/decoration`: new `DomDecoration` + `DomDecorationStyle` types
    (framework-agnostic, `content: unknown`). Interactive by default
    (`pointer-events: auto`), configurable to `'none'`.
  - `@osdlabel/fabric-osd`: `DecorationLayer` creates, positions, and owns the DOM
    roots (id-stable diffing, unified positioning with text decorations), and
    exposes `onDomDecorations` — a subscription that fires on membership change
    only, so portals never thrash during pan/zoom/drag. Entry identity is stable
    so SolidJS `<For>` reuses rows. `content` is stable config; dynamic data flows
    through the app's own reactivity inside the mounted component.
  - `@osdlabel/react` / `@osdlabel/solid`: new `renderDomDecoration` prop on the
    annotator wires the bridge (React `createPortal`, Solid `<Portal>`).

  Also includes a prior dependency-maintenance chore: project dependencies were
  updated, notably patching the vulnerable `fabric` 7.2.0 to 7.4.0.

### Patch Changes

- Updated dependencies [2acbf8a]
  - @osdlabel/annotation@0.2.0
  - @osdlabel/viewer-api@0.2.0

## 0.1.0

### Minor Changes

- 187721c: First Beta release of osdlabel

### Patch Changes

- Updated dependencies [187721c]
  - @osdlabel/annotation@0.1.0
  - @osdlabel/viewer-api@0.1.0
