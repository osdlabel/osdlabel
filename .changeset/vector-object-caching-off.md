---
'@osdlabel/fabric-annotations': patch
---

Panning and zooming an image with many annotations is faster. Rectangles, circles, lines, points, polylines and polygons are now drawn straight onto the overlay instead of through Fabric's per-object cache, which was redrawn for every object on every frame of a zoom and on some frames of a pan. With 500 shapes in one cell, the overlay's median time per frame fell from 37 to 2 ms while panning and from 78 to 2 ms while zooming, measured with software rendering.

Shapes look the same except at their edges, which are sharper: a shape is no longer blurred when it is large on screen or while a handle is dragged, and the tips of a polygon's sharp corners are no longer cut off. A shape with an `opacity` below 1 and both a fill and a stroke, or with a shadow, keeps the cache, because it would look different without it. Saved annotations are unchanged.
