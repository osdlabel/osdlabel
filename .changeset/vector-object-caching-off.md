---
'@osdlabel/fabric-annotations': patch
'osdlabel': patch
'@osdlabel/solid': patch
'@osdlabel/react': patch
---

Panning and zooming an image with many annotations is faster. Rectangles, circles, lines, points, polylines and polygons are now drawn straight onto the overlay instead of through Fabric's per-object cache, which was redrawn for every object on every frame of a zoom and on some frames of a pan. With 500 shapes in one cell, the median frame fell from 64 to 20 ms while panning and from 95 to 16 ms while zooming; dragging a selection of 200 rectangles fell from 76 to 13 ms. These were measured with software rendering, so only the comparison is meaningful.

Known cost: very detailed outlines, such as traced ones, can pan more slowly. In the same measurements the crossover was between 500 and 2,000 points per shape, and 200 polygons of 2,000 points took 84 ms per frame instead of 70, or 135 instead of 68 when twice as large. Zooming them was still faster.

Shapes look the same except at their edges, which are sharper: a shape is no longer blurred when it is large on screen, the tips of a polygon's sharp corners are no longer cut off, and while a handle scales a shape its stroke keeps its true width instead of being stretched. A shape that would look different without the cache keeps it: one with an `opacity` below 1 and two or more of a fill, a stroke and a background, with a shadow, or with a `globalCompositeOperation` other than `source-over`. Saved annotations are unchanged.

New export: `vectorObjectCaching` (and its parameter type `VectorPaint`) makes that decision. A host that revives objects itself, with `deserializeFabricObject` for example, should apply it: `obj.set({ objectCaching: vectorObjectCaching(obj) })`.
