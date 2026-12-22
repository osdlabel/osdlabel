---
'@osdlabel/fabric-annotations': patch
'@osdlabel/fabric-osd': patch
---

The brush's cursor ring is hidden while the pointer is off the image, instead of staying where the pointer left it, and returns with the pointer (#239). In paint mode `FabricOverlay` now forwards the pointer leaving the viewer to Fabric as a `pointerout`, so Fabric's `mouse:out` fires on the canvas in that mode.
