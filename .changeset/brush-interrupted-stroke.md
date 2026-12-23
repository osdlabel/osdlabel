---
'@osdlabel/fabric-annotations': patch
'osdlabel': patch
'@osdlabel/solid': patch
'@osdlabel/react': patch
---

A brush stroke is no longer lost when the brush is taken away mid-stroke (#239). Changing the tool, switching to a context without the brush, making another cell active, giving the cell another image, clearing or removing the cell, or changing the key bindings or `brushOptions.maxCells` with the button still down now commits what has been painted so far, into the image and context the stroke began in. Before, the stroke was discarded without notice. `Escape` and a press the platform cancels (`pointercancel`) still discard it.

`SegmentationBrushTool.deactivate()` commits the stroke in progress, so a host driving the tool itself gets `onCommit` from inside that call; call `cancel()` first to discard the stroke instead. The other drawing tools still drop a half-drawn shape.

Unmounting the whole annotator mid-stroke still drops the stroke, and `onAnnotationsChange` is not called for it. A brush callback such as `onCoarsen` can still run in two rare cases: React before 19.2, when the annotator is removed while a `<Suspense>` around it shows its fallback, and Solid, when it is removed in one transition while another that removes its cell is pending.

`actions.loadAnnotations` mid-stroke keeps the stroke for the user's release to commit when it creates a mask, or when the mask it refines comes back unchanged (same id, image and context, same stored payload), so an autosave echoing back costs nothing. Otherwise it drops the stroke, and it drops a new mask when the load filled its context's `maxCount`; before, releasing could write a refined mask over the one just loaded. After a load, only the release commits the stroke: a change of image, tool, context, cell or grid drops it, so it is not carried into a newly loaded document. One case is not caught: releasing after another document was loaded that shows the same image id, for a new mask, or for a refined one if that document holds an identical mask under the same id.

`actions.loadAnnotations` also clears `selectedAnnotationId` when it names an annotation that is not among those loaded. It used to stay, and came alive again if a later load brought the id back.

New API, for a host that drives the brush without the bindings, which do both:

- `AnnotationTool.onAnnotationsReplace()`, optional: call it before replacing every annotation, and call the function it returns right after, or a stroke open during the load may be committed into the annotations loaded.
- `SegmentationBrushToolConfig.isTargetUnchanged`, optional: return whether the mask the open stroke refines is still what `getTarget` returned at the press. Without it, a refining stroke is discarded by a load. `buildSegmentationBrushConfig` supplies it.

**Switching documents.** Because a change of image now commits the open stroke, load the new document's annotations (or `{}`) before reassigning a cell's image, or mount one annotator per document by `key`. A host that reassigns first is told of the old document's stroke when it may already consider the new one current. Capture the document's id at mount rather than reading a moving value in `onAnnotationsChange`.

An error a host callback such as `brushOptions.onCoarsen` throws while an interrupted stroke is committed is reported as uncaught (`reportError`), as one thrown on the pointer's release is, and does not stop the change that interrupted the stroke.
