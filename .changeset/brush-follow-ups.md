---
'@osdlabel/fabric-annotations': patch
'@osdlabel/fabric-osd': patch
'@osdlabel/react': patch
'@osdlabel/solid': patch
'osdlabel': patch
---

Segmentation brush follow-ups (#163).

- The brush's cursor ring resizes as soon as the radius changes by any route, the toolbar's slider and `actions.setBrushRadius` included. It used to follow only the resize keys and the next pointer move. The ring is redrawn as the canvas renders, so a host that drives `SegmentationBrushTool` without the framework hooks calls `canvas.requestRenderAll()` after changing the radius.
- Changing `brushOptions.maxCells` no longer rebuilds the active tool unless it is the brush. It used to drop a polyline or any other drawing in progress. The brush is still rebuilt, because the cap sizes its buffer.
- Internal cleanups with no change in behaviour: the renderer and the brush's live preview read a mask's tint through one function, `FabricOverlay.setMode` sweeps the canvas in one place, and an unexported error class is gone. An import over `maxTotalMaskCells` fails with the same `SerializationError` and message as before.
