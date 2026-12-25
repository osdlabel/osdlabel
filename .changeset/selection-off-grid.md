---
'osdlabel': patch
'@osdlabel/solid': patch
'@osdlabel/react': patch
---

The selection is dropped when the grid stops showing the selected annotation's image, in both bindings: `assignImageToCell`, `unassignImageFromCell` and `setGridDimensions` set `selectedAnnotationId` to `null` when they take the last cell showing it away. It is kept while another cell still shows the image.

Before, React kept it, so after switching a cell's image and back, Delete removed an annotation that nothing on screen marked as selected. Solid kept or dropped it depending on the order its effects ran in, and could drop it even with the image still shown in another cell. A selection a host makes before it shows the image is kept.
