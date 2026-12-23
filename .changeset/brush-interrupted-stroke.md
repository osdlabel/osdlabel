---
'@osdlabel/fabric-annotations': patch
'osdlabel': patch
'@osdlabel/solid': patch
'@osdlabel/react': patch
---

A brush stroke is no longer lost when the brush is taken away mid-stroke (#239). Changing the tool, switching to a context without the brush, making another cell active, giving the cell another image, clearing or removing the cell, or changing the key bindings or `brushOptions.maxCells` with the button still down now commits what has been painted so far, into the image and context the stroke began in. Before, the stroke was discarded without notice. `Escape` and a press the platform cancels (`pointercancel`) still discard it.

`SegmentationBrushTool.deactivate()` commits the stroke in progress, so a host driving the tool itself gets `onCommit` from inside that call; call `cancel()` first to discard the stroke instead. The other drawing tools still drop a half-drawn shape.

Two cases still drop the stroke. Unmounting the whole annotator mid-stroke drops it and calls none of the host's callbacks. `actions.loadAnnotations` drops the open stroke before it replaces the annotations, so a stroke painted on one document cannot be committed into the next; before, releasing the button after such a load did that.

An error a host callback such as `brushOptions.onCoarsen` throws while an interrupted stroke is committed is reported as uncaught (`reportError`), as one thrown on the pointer's release is, and does not stop the change that interrupted the stroke.
