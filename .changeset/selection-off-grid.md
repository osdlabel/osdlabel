---
'osdlabel': minor
'@osdlabel/solid': minor
'@osdlabel/react': minor
---

The selection behaves the same in both bindings when the grid changes. `selectedAnnotationId` is kept when a cell gets another image, two cells swap theirs, a cell is maximised, or the grid is resized. React kept it; Solid kept or cleared it depending on the order its effects ran in.

**Behaviour changes:**

- **Delete and Backspace leave the selected annotation alone while no cell shows its image.**
- **The select tool marks the selected annotation on the canvas again** when the active cell shows its image again, and when you go back to the tool from another one. Before, nothing marked it, though Delete still deleted it. An annotation that is read-only stays selected in `selectedAnnotationId` without a mark, and Delete leaves it alone.

For a host that calls `mapKeyEventToActions` itself: it reads an optional `isSelectedAnnotationShown`. Without it, the delete keys do not check whether the image is shown, as before.
