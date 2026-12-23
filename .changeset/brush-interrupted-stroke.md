---
'@osdlabel/fabric-annotations': patch
'@osdlabel/solid': patch
'@osdlabel/react': patch
---

A brush stroke is no longer lost when the brush is taken away mid-stroke (#239). Changing the tool, switching to a context without the brush, making another cell active, giving the cell another image, clearing or removing the cell, or changing the key bindings or `brushOptions.maxCells` with the button still down now commits what has been painted so far, into the image and context the stroke began in. Before, the stroke was discarded without notice. `Escape` and a press the platform cancels (`pointercancel`) still discard it.

`SegmentationBrushTool.deactivate()` commits the stroke in progress, so a host driving the tool itself gets `onCommit` from inside that call; call `cancel()` first to discard the stroke instead. The other drawing tools still drop a half-drawn shape.

Unmounting the annotator mid-stroke commits the stroke too, and `onAnnotationsChange` is then called once while the annotator unmounts. It is not called at unmount when every change has already been reported, and an error the handler throws there is logged with `console.error`, not thrown, so it cannot break the unmount.
