---
'@osdlabel/fabric-osd': patch
---

Panning and zooming an image with many annotations is faster when most of them are out of view. The overlay no longer draws annotations that are outside the cell. This applies at the rotations the library itself uses (0, 90, 180 and 270 degrees, flipped or not); at any other angle, which only code driving the OpenSeadragon viewer directly can set, everything is drawn as before. What is shown does not change.
