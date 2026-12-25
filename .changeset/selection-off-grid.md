---
'osdlabel': minor
'@osdlabel/solid': minor
'@osdlabel/react': minor
---

The selection behaves the same in both bindings when the grid changes. `selectedAnnotationId` is kept when a cell gets another image, two cells swap theirs, a cell is maximised, or the grid is resized. React kept it; Solid kept or cleared it depending on the order its effects ran in.

**Behaviour changes:**

- **Delete and Backspace leave the selected annotation alone while no cell shows its image.** Nor do they delete it, as they did in React, once the image is back with nothing marking it as selected: when the active cell shows it again with the select tool on, it is selected on the canvas again.
- If it cannot be selected again, because its context is no longer the active one, the selection is cleared at that point.

For a host that calls `mapKeyEventToActions` itself: it reads an optional `isSelectedAnnotationShown`. Without it, the delete keys do not check whether the image is shown, as before.
