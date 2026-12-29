# @osdlabel/fabric-annotations

## 0.26.0

### Patch Changes

- d104ab2: Segmentation brush follow-ups (#163).
  - The brush's cursor ring resizes as soon as the radius changes by any route, the toolbar's slider and `actions.setBrushRadius` included. It used to follow only the resize keys and the next pointer move. The ring is redrawn as the canvas renders, so a host that drives `SegmentationBrushTool` without the framework hooks calls `canvas.requestRenderAll()` after changing the radius.
  - Changing `brushOptions.maxCells` no longer rebuilds the active tool unless it is the brush. It used to drop a polyline or any other drawing in progress. The brush is still rebuilt, because the cap sizes its buffer.
  - Internal cleanups with no change in behaviour: the renderer and the brush's live preview read a mask's tint through one function, `FabricOverlay.setMode` sweeps the canvas in one place, and an unexported error class is gone. An import over `maxTotalMaskCells` fails with the same `SerializationError` and message as before.

- a2f4edc: A brush stroke is no longer lost when the brush is taken away mid-stroke (#239). Changing the tool, switching to a context without the brush, making another cell active, giving the cell another image, clearing or removing the cell, or changing the key bindings or `brushOptions.maxCells` with the button still down now commits what has been painted so far, into the image and context the stroke began in. Before, the stroke was discarded without notice. `Escape` and a press the platform cancels (`pointercancel`) still discard it.

  `SegmentationBrushTool.deactivate()` commits the stroke in progress, so a host driving the tool itself gets `onCommit` from inside that call; call `cancel()` first to discard the stroke instead. The other drawing tools still drop a half-drawn shape.

  Unmounting the whole annotator mid-stroke still drops the stroke, and `onAnnotationsChange` is not called for it. A brush callback such as `onCoarsen` can still run in two rare cases: React before 19.2, when the annotator is removed while a `<Suspense>` around it shows its fallback, and Solid, when it is removed in one transition while another that removes its cell is pending.

  `actions.loadAnnotations` mid-stroke keeps the stroke for the user's release to commit when it creates a mask, or when the mask it refines comes back unchanged (same id, image and context, same stored payload), so an autosave echoing back costs nothing. Otherwise it drops the stroke, and it drops a new mask when the load filled its context's `maxCount`; before, releasing could write a refined mask over the one just loaded. After a load, only the release commits the stroke: a change of image, tool, context, cell or grid drops it, so it is not carried into a newly loaded document. One case is not caught: releasing after another document was loaded that shows the same image id, for a new mask, or for a refined one if that document holds an identical mask under the same id.

  `actions.loadAnnotations` also clears `selectedAnnotationId` when it names an annotation that is not among those loaded. It used to stay, and came alive again if a later load brought the id back.

  New API, for a host that drives the brush without the bindings, which do both:
  - `AnnotationTool.onAnnotationsReplace()`, optional: call it before replacing every annotation, and call the function it returns right after, or a stroke open during the load may be committed into the annotations loaded.
  - `SegmentationBrushToolConfig.isTargetUnchanged`, optional: return whether the mask the open stroke refines is still what `getTarget` returned at the press. Without it, a refining stroke is discarded by a load. `buildSegmentationBrushConfig` supplies it.

  **Switching documents.** Because a change of image now commits the open stroke, load the new document's annotations (or `{}`) before reassigning a cell's image, or mount one annotator per document by `key`. A host that reassigns first is told of the old document's stroke when it may already consider the new one current. Capture the document's id at mount rather than reading a moving value in `onAnnotationsChange`.

  An error a host callback such as `brushOptions.onCoarsen` throws while an interrupted stroke is committed is reported as uncaught (`reportError`), as one thrown on the pointer's release is, and does not stop the change that interrupted the stroke.

- a2f4edc: The brush's cursor ring is hidden while the pointer is off the image, instead of staying where the pointer left it, and returns with the pointer (#239). Changing the radius while the pointer is away, as with the toolbar's slider, shows the ring where the pointer left, and hides it again 0.8 seconds after the last change. In paint mode `FabricOverlay` now forwards the pointer leaving the viewer to Fabric as a `pointerout`, so Fabric's `mouse:out` fires on the canvas in that mode.
- 9795646: Panning and zooming an image with many annotations is faster. Rectangles, circles, lines, points, polylines and polygons are now drawn straight onto the overlay instead of through Fabric's per-object cache, which was redrawn for every object on every frame of a zoom and on some frames of a pan. With 500 shapes in one cell, the median frame fell from 64 to 20 ms while panning and from 95 to 16 ms while zooming; dragging a selection of 200 rectangles fell from 76 to 13 ms. These were measured with software rendering, so only the comparison is meaningful.

  Known cost: very detailed outlines, such as traced ones, can pan more slowly. In the same measurements the crossover was between 500 and 2,000 points per shape, and 200 polygons of 2,000 points took 84 ms per frame instead of 70, or 135 instead of 68 when twice as large. Zooming them was still faster.

  Shapes look the same except at their edges, which are sharper: a shape is no longer blurred when it is large on screen, the tips of a polygon's sharp corners are no longer cut off, and while a handle scales a shape its stroke keeps its true width instead of being stretched. A shape that would look different without the cache keeps it: one with an `opacity` below 1 and two or more of a fill, a stroke and a background, with a shadow, or with a `globalCompositeOperation` other than `source-over`. Saved annotations are unchanged.

  New export: `vectorObjectCaching` (and its parameter type `VectorPaint`) makes that decision. A host that revives objects itself, with `deserializeFabricObject` for example, should apply it: `obj.set({ objectCaching: vectorObjectCaching(obj) })`.
  - @osdlabel/annotation@0.26.0
  - @osdlabel/annotation-context@0.26.0
  - @osdlabel/mask@0.26.0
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
  - @osdlabel/annotation-context@0.25.0
  - @osdlabel/mask@0.25.0
  - @osdlabel/viewer-api@0.25.0

## 0.24.0

### Patch Changes

- @osdlabel/annotation@0.24.0
- @osdlabel/annotation-context@0.24.0
- @osdlabel/viewer-api@0.24.0

## 0.23.0

### Patch Changes

- @osdlabel/annotation@0.23.0
- @osdlabel/annotation-context@0.23.0
- @osdlabel/viewer-api@0.23.0

## 0.22.0

### Minor Changes

- 83ad4d4: Rectangles are painted where their geometry says.

  Fabric 7 places an object by its centre unless an origin is set, and the rectangle tool and `buildFabricObjectFromGeometry` never set one. So every rectangle was painted centred on the corner its geometry records, half its size up and to the left of the drag, and labels, measurements and exports computed from the geometry landed away from what the user saw. Rectangles are now built and read by their centre, and `getGeometryFromFabricObject` derives the corner from the object's centre, whatever origin it carries.

  **What a rectangle's geometry means**, now written on `RectangleGeometry`: `origin`, `width` and `height` are the box before rotation, and `rotation` turns that box about its centre, `origin + (width / 2, height / 2)`. So rotating a rectangle changes only its `rotation`, and the new `rectangleCorners` (in `@osdlabel/geometry`, re-exported by `@osdlabel/decoration`, `osdlabel` and both bindings) gives the corners of the shape it describes. **Behaviour change:** earlier releases' `centroid` and `boundingBox` turned a rotated rectangle about `origin` instead; they now turn it about its centre, as the editor does. Unrotated rectangles are unaffected. Earlier releases read `origin` back as the centre the rectangle was painted at; on a rectangle never edited, that point is also the top-left corner of the drag.

  **Rectangles saved by earlier releases** (0.21.0 and before) still paint where users saw them, since their saved Fabric data is what is drawn. Their geometry is loaded as saved, so it stays half the rectangle's size from the shape on screen until the rectangle is next edited, when it is read back from the shape's centre. `deserialize` does not change it. To correct such rectangles on load, pass each loaded annotation through the new `migrateLegacyRectangle`. It recomputes an earlier release's rectangle's geometry from where it is painted, and returns anything else unchanged. It is opt-in and tree-shakeable, exported from `@osdlabel/fabric-annotations` (also as `@osdlabel/fabric-annotations/legacy-rectangle`), `osdlabel` and both bindings.

### Patch Changes

- Updated dependencies [83ad4d4]
  - @osdlabel/annotation@0.22.0
  - @osdlabel/annotation-context@0.22.0
  - @osdlabel/viewer-api@0.22.0

## 0.21.0

### Patch Changes

- Updated dependencies [b829f81]
  - @osdlabel/viewer-api@0.21.0
  - @osdlabel/annotation-context@0.21.0
  - @osdlabel/annotation@0.21.0

## 0.20.0

### Patch Changes

- @osdlabel/annotation@0.20.0
- @osdlabel/annotation-context@0.20.0
- @osdlabel/viewer-api@0.20.0

## 0.19.2

### Patch Changes

- @osdlabel/annotation@0.19.2
- @osdlabel/annotation-context@0.19.2
- @osdlabel/viewer-api@0.19.2

## 0.19.1

### Patch Changes

- @osdlabel/annotation@0.19.1
- @osdlabel/annotation-context@0.19.1
- @osdlabel/viewer-api@0.19.1

## 0.19.0

### Minor Changes

- 3944fcf: An annotation that cannot be rendered no longer empties its image's canvas, and is no longer dropped silently (#209).

  `ViewerCell` rebuilt every annotation's Fabric object with `Promise.all`. One whose stored `rawAnnotationData` named a Fabric class that isn't registered failed the whole rebuild, so the canvas stayed empty for that image and the error surfaced only as an unhandled promise rejection. One whose data was malformed for a known class was dropped by Fabric's loader with no error at all.

  Each annotation is now built on its own. One that fails is skipped on the canvas and stays in state, and the rest of the image's annotations render as usual. The failure is reported:
  - **`onAnnotationRenderError({ annotation, error })`:** a new optional prop on `AnnotatorProvider` and `Annotator`, called once per skipped annotation. If it throws, the error is logged with `console.error` and the remaining failures are still reported.
  - **Without it:** a `console.warn` naming the annotation and its image.

  A rebuild that is superseded, or cancelled because the cell unmounted, reports nothing.

  **Behaviour change in `@osdlabel/fabric-annotations`:** `deserializeFabricObject` (and so `createFabricObjectFromRawData`) now rejects with Fabric's error when a Fabric payload cannot be revived, including malformed data that Fabric's `enlivenObjects` used to swallow. It still resolves to `null` for an envelope whose `format` is not `'fabric'`.

  `osdlabel` exports the pieces both frameworks use: `settleAnnotationObjects(annotations, build)`, `reportAnnotationRenderFailures(failures, report)`, `warnAnnotationRenderError`, and the `AnnotationRenderFailure` and `SettledAnnotationObjects` types.

### Patch Changes

- @osdlabel/annotation@0.19.0
- @osdlabel/annotation-context@0.19.0
- @osdlabel/viewer-api@0.19.0

## 0.18.0

### Patch Changes

- @osdlabel/annotation@0.18.0
- @osdlabel/annotation-context@0.18.0
- @osdlabel/viewer-api@0.18.0

## 0.17.0

### Patch Changes

- @osdlabel/annotation@0.17.0
- @osdlabel/annotation-context@0.17.0
- @osdlabel/viewer-api@0.17.0

## 0.16.0

### Patch Changes

- @osdlabel/annotation@0.16.0
- @osdlabel/annotation-context@0.16.0
- @osdlabel/viewer-api@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [68d3ddf]
  - @osdlabel/annotation@0.15.0
  - @osdlabel/viewer-api@0.15.0
  - @osdlabel/annotation-context@0.15.0

## 0.14.0

### Patch Changes

- @osdlabel/annotation@0.14.0
- @osdlabel/annotation-context@0.14.0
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
  - @osdlabel/annotation-context@0.13.0
  - @osdlabel/viewer-api@0.13.0

## 0.12.0

### Minor Changes

- 9d54b96: Identify a double click's own vertices by press sequence instead of screen distance.

  A double click delivers both of its `pointerdown`s before `onDoubleClick`, so a tool that accumulates points on press has already picked up extra vertices — two, one, or none, because a press landing on an existing annotation is suppressed and never reaches the tool, and a press may instead have closed the path. `PolylineTool` decided which case it was geometrically, measuring the last two vertices against the release point.

  That was inexact in one narrow case: with the first press suppressed _and_ the previous vertex within the first-press bound of the release, it dropped the vertex the second press placed. It also hand-composed OpenSeadragon's `clickDistThreshold` and `dblClickDistThreshold` into two constants, while `FabricOverlay` reads those off the tracker at runtime — so changing `OpenSeadragon.DEFAULT_SETTINGS.dblClickDistThreshold` moved one and not the other.

  `FabricOverlay` now stamps every forwarded `pointerdown` with a monotonic press sequence, exposed as `ToolOverlay.pressSeqOf(event)`, and passes the pair of sequences that formed the gesture as an optional third argument to `onDoubleClick`. A tool stamps each accumulated entry with the sequence that placed it, and drops the tail entry only when it carries the _second_ press's sequence and the entry before it carries the first's. That preserves the existing behaviour exactly — the path still ends at the double-clicked point, because the gesture's first press places a real vertex and only its second is redundant — while making all three counts one rule: a press that never reached the tool stamped no entry, so a gesture that contributed a single vertex leaves it alone rather than discarding a deliberate click.

  `pressSeqOf` is keyed on the synthetic event the overlay dispatches — the one a tool receives — and populated only for presses, so every other event returns `undefined`. `undefined` needs no special case: it fails the same equality check as any other non-match, so a vertex the overlay did not place is never removed.

  Both additions are optional or additive: `DoubleClickCallback` and `AnnotationTool.onDoubleClick` gain a trailing optional parameter, which existing implementations remain assignable to. `ToolOverlay` gains a required `pressSeqOf`, so a custom implementation of that interface must add it — hence minor rather than patch. Adding it is a one-liner: an overlay that does not forward presses can `return undefined`, which every consumer already has to handle, and which means "not a tracked press" — the tool then drops nothing rather than dropping the wrong thing.

  Both framework hooks relayed the double click as `(e, p) => tool.onDoubleClick?.(e, p)`, dropping the third argument, so the pair never reached the tool. Fixed in `@osdlabel/solid` and `@osdlabel/react`.

  `SECOND_PRESS_SCREEN_PX` and `FIRST_PRESS_SCREEN_PX` are gone from `@osdlabel/fabric-annotations`.

### Patch Changes

- @osdlabel/annotation@0.12.0
- @osdlabel/annotation-context@0.12.0
- @osdlabel/viewer-api@0.12.0

## 0.11.1

### Patch Changes

- @osdlabel/annotation@0.11.1
- @osdlabel/annotation-context@0.11.1
- @osdlabel/viewer-api@0.11.1

## 0.11.0

### Minor Changes

- a158bf4: Make double click finish a polyline again, and add the overlay double-click event it needs.

  `PolylineTool` ended an in-progress path as an open polyline when `event.detail === 2`, but that branch could never run. Tools are driven from `pointerdown`, whose `detail` is 0 by specification, so double click did nothing at all — leaving Enter and the close target as the only ways to end a path (#168).

  Double clicks cannot come from Fabric here. Fabric's `mouse:dblclick` is raised from a native `dblclick` listener on the upper canvas, but that canvas is `pointerEvents: 'none'` and all input is routed through an OSD `MouseTracker`, so the browser's own `dblclick` targets the container and the upper canvas only ever sees synthetic pointer events.
  - `FabricOverlay` gains `onDoubleClick(callback)`, returning an unsubscribe function. It pairs consecutive releases using the tracker's own `clickTimeThreshold` / `clickDistThreshold` / `dblClickTimeThreshold` / `dblClickDistThreshold` rather than redeclaring them. Subscribing resets the pairing, so a click made under a previous tool cannot pair with the first click under the next one.
  - `AnnotationTool` gains `onDoubleClick(event, imagePoint)`, defaulting to a no-op on `BaseTool`. Custom tools implementing the interface directly will need it; those extending `BaseTool` are unaffected.
  - Both framework `useAnnotationTool` hooks route the overlay event to the active tool.

  Note for anyone implementing `AnnotationTool` directly: a double click still delivers both of its `pointerdown`s before `onDoubleClick`, so a tool that accumulates points on press may have picked up two extra vertices — or one, or none, since a press landing on an existing annotation is suppressed and never reaches the tool. `PolylineTool` decides which case it is geometrically, using two screen-space bounds derived from OpenSeadragon's click thresholds.

### Patch Changes

- @osdlabel/annotation@0.11.0
- @osdlabel/annotation-context@0.11.0
- @osdlabel/viewer-api@0.11.0

## 0.10.1

### Patch Changes

- @osdlabel/annotation@0.10.1
- @osdlabel/annotation-context@0.10.1
- @osdlabel/viewer-api@0.10.1

## 0.10.0

### Minor Changes

- b030137: Honour `ToolConstraint.defaultStyle` in the polyline and free-hand previews, and mark vertices while drawing.

  `PolylineTool` and `FreeHandPathTool` hardcoded a translucent black dashed preview and only reached `defaultStyle` once the annotation was committed, so on dark imagery the whole drawing interaction happened blind. No vertex marker was drawn either, which left the 10px close target on the first vertex — the only route to a closed polygon — invisible.
  - Both tools now build their preview from the resolved style via the new `getPreviewOptions(style, zoom)` (exported from `@osdlabel/fabric-annotations`), the way `ShapeTool` already did. The preview stays distinguishable from a committed annotation by being unfilled and dashed; the dash pattern comes from the style's `strokeDashArray` when it sets one, otherwise from `DEFAULT_PREVIEW_DASH_SCREEN_PX`. Stroke width and dash lengths are divided by zoom, matching the screen-pixel semantics `AnnotationStyle.strokeWidth` documents — measured in image pixels they collapse to a sub-pixel hairline whenever the image is larger than its viewport.
  - The style-resolution merge moved to a shared `BaseTool.resolveStyle()`, and is re-resolved when the annotation is committed rather than reused from draw time, so switching annotation context mid-draw no longer stores a shape under one context painted in another's colour.
  - New `VertexMarkerLayer` draws a marker per clicked vertex while a polyline is in progress, with the first one a larger hollow ring that fills in once the pointer is within the close threshold. Appearance is configurable through `VertexMarkerOptions` — on the `PolylineTool` constructor, via `createAnnotationTool({ vertexMarkers })`, or as a `vertexMarkers` prop on `<Annotator>` in `@osdlabel/solid` and `@osdlabel/react`; `{ enabled: false }` turns the markers off. Radii default to `DEFAULT_VERTEX_MARKER_RADIUS_PX` / `DEFAULT_FIRST_VERTEX_MARKER_RADIUS_PX` and colours to the resolved style's `strokeColor`.
  - `AnnotationStyle` gains an optional `pointRadius`, defaulting to the new `DEFAULT_POINT_RADIUS` (5) and included in `DEFAULT_ANNOTATION_STYLE`. It is honoured by `PointTool` and by `buildFabricObjectFromGeometry`, which takes it as a new optional third argument, so imported and drawn points scale identically. Point annotations previously could not be resized at all.
  - Preview and marker objects carry no `id` and are flagged `_readOnly`. Previews previously lacked the flag, so `FabricOverlay.setMode('annotation')` would make an in-progress preview selectable.

  Additive throughout: `pointRadius` and the `buildFabricObjectFromGeometry` argument are optional, and the new `style` argument to the protected `ShapeTool.createPreview` is appended, so existing subclasses continue to compile.

### Patch Changes

- Updated dependencies [b030137]
  - @osdlabel/annotation@0.10.0
  - @osdlabel/annotation-context@0.10.0
  - @osdlabel/viewer-api@0.10.0

## 0.9.0

### Patch Changes

- @osdlabel/annotation@0.9.0
- @osdlabel/annotation-context@0.9.0
- @osdlabel/viewer-api@0.9.0

## 0.8.1

### Patch Changes

- @osdlabel/annotation@0.8.1
- @osdlabel/annotation-context@0.8.1
- @osdlabel/viewer-api@0.8.1

## 0.8.0

### Patch Changes

- @osdlabel/annotation@0.8.0
- @osdlabel/annotation-context@0.8.0
- @osdlabel/viewer-api@0.8.0

## 0.7.2

### Patch Changes

- @osdlabel/annotation@0.7.2
- @osdlabel/annotation-context@0.7.2
- @osdlabel/viewer-api@0.7.2

## 0.7.1

### Patch Changes

- ee551bd: Bring every README up to date with the features shipped since they were last written, and republish so the new content reaches npm.
  - Add the missing README for `@osdlabel/geometry`, the package the geometry math and `circleToBoundingRectangle` moved into. The root README's package layout lists it too.
  - Document what's new: polygon/polyline vertex editing (`PolyVertexEditor`), circle→rectangle conversion, per-cell `contrast` alongside `exposure`/`inverted`, the `customControl` overlay mode with its `createDragValueControl` / `createDragVectorControl` factories, `ViewerControlId` / `VIEWER_CONTROL_SPECS`, and `.` / `,` context cycling.
  - Drop `initFabricModule()` from every quick start — `FabricOverlay` now calls it on construction. The call stays documented as the escape hatch for building Fabric objects before an overlay exists.
  - Fix inaccuracies: `composeProviders` takes an array (not varargs) and `createMeasurementProvider` requires an options object, so the decoration examples did not compile; the geometry union member is `polygon`, not `path`; and the `@osdlabel/solid` / `@osdlabel/react` install commands no longer list `valibot`, which is not a peer dependency of either.
  - Replace the root README's keyboard table with the actual `DEFAULT_KEYBOARD_SHORTCUTS`, which had drifted — the polyline tool is `d` and freehand is `f`, and the `Shift`-modified view/tone bindings were missing entirely.

- Updated dependencies [ee551bd]
  - @osdlabel/annotation@0.7.1
  - @osdlabel/annotation-context@0.7.1
  - @osdlabel/viewer-api@0.7.1

## 0.7.0

### Patch Changes

- Updated dependencies [49b5003]
  - @osdlabel/viewer-api@0.7.0
  - @osdlabel/annotation-context@0.7.0
  - @osdlabel/annotation@0.7.0

## 0.6.0

### Patch Changes

- Updated dependencies [3912c83]
  - @osdlabel/viewer-api@0.6.0
  - @osdlabel/annotation-context@0.6.0
  - @osdlabel/annotation@0.6.0

## 0.5.0

### Patch Changes

- @osdlabel/annotation@0.5.0
- @osdlabel/annotation-context@0.5.0
- @osdlabel/viewer-api@0.5.0

## 0.4.0

### Minor Changes

- 6fb9f49: Register the Fabric `id` custom property automatically. `FabricOverlay`'s constructor now calls `initFabricModule()`, so annotations serialize their `id` (and the overlay's clear filter works) without consumers remembering the setup call. `initFabricModule()` remains exported and is now idempotent and merge-safe — it adds `id` to any existing `customProperties` instead of overwriting them — so explicit calls and consumer-registered custom properties are both preserved.
- 6fb9f49: Add `createAnnotationFromGeometry` for seeding annotations from external geometry without the manual Fabric round-trip. The `osdlabel` umbrella (and the `@osdlabel/react` / `@osdlabel/solid` re-exports) gains `createAnnotationFromGeometry(geometry, { imageId, contextId, toolType, style?, id?, label? })`, which builds a complete `OsdAnnotation` including the Fabric `rawAnnotationData` envelope and guarantees the `id` survives serialization. `@osdlabel/fabric-annotations` exposes the underlying `buildFabricObjectFromGeometry` (the inverse of `getGeometryFromFabricObject`).

### Patch Changes

- 6fb9f49: Widen the published `fabric` and `openseadragon` peer ranges from exact pins to caret ranges (`fabric: ^7.4.0`, `openseadragon: ^5.0.1`) to reduce install friction in monorepos and shared-install setups. The `fabric` floor stays at 7.4.0 to exclude the <7.4 CVE. Dev/workspace installs remain pinned to exact versions via the default pnpm catalog; the ranges are sourced from a new named `peers` catalog used only in `peerDependencies`.
  - @osdlabel/annotation@0.4.0
  - @osdlabel/annotation-context@0.4.0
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
  - @osdlabel/annotation-context@0.3.0
  - @osdlabel/viewer-api@0.3.0

## 0.2.2

### Patch Changes

- 54f4f59: Fix point annotations being incorrectly resizable. Point annotations now have `hasControls: false` set both when first drawn and when loaded from serialized state, so they can only be moved, not scaled.
  - @osdlabel/annotation@0.2.2
  - @osdlabel/annotation-context@0.2.2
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
  - @osdlabel/annotation-context@0.2.1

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
  - @osdlabel/annotation-context@0.2.0
  - @osdlabel/viewer-api@0.2.0

## 0.1.0

### Minor Changes

- 187721c: First Beta release of osdlabel

### Patch Changes

- Updated dependencies [187721c]
  - @osdlabel/annotation@0.1.0
  - @osdlabel/annotation-context@0.1.0
  - @osdlabel/viewer-api@0.1.0
