---
'osdlabel': minor
'@osdlabel/solid': minor
'@osdlabel/react': minor
---

The selection no longer ends by itself, and behaves the same in both bindings. Only the user or your code ends it, or deleting the annotation. **Behaviour changes:**

- **A selected annotation stays selected when the canvas is rebuilt**: when you update any annotation of its image, change the active or displayed contexts, or the user finishes moving it. One the user had clicked was deselected by each of these before.
- `selectedAnnotationId` is kept when a cell gets another image, two cells swap theirs, a cell is maximised, or the grid is resized. React kept it; Solid kept or cleared it depending on the order its effects ran in.
- **Delete and Backspace leave the selected annotation alone while no cell shows its image.**
- **The select tool marks the selected annotation on the canvas**, after a rebuild, when the active cell shows its image again, and when you go back to the tool from another one. Before, one could be selected with nothing marking it, though Delete still deleted it. An annotation that is read-only stays selected in `selectedAnnotationId` without a mark, and Delete leaves it alone.
- Selecting a mask with `maskStyle.selectedFill` set keeps it selected: drawing it in that colour deselected it.

A press on empty canvas deselects, as before. For a host that calls `mapKeyEventToActions` itself: it reads an optional `isSelectedAnnotationShown`. Without it, the delete keys do not check whether the image is shown, as before.
