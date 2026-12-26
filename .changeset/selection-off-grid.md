---
'osdlabel': minor
'@osdlabel/fabric-annotations': minor
'@osdlabel/solid': minor
'@osdlabel/react': minor
---

There is one source of truth for the selection: while the select tool is on, the canvas marks the annotation `selectedAnnotationId` names, and only what the user does on the canvas is written back to it. Both bindings now behave the same. **Behaviour changes:**

- **What your code selects is marked on the canvas**, and so is a mask just painted, once the select tool is on. Selecting another annotation, or none, moves or removes the mark. The mark used to stay where the user had last clicked, and Delete deleted that annotation instead of the selected one, also after `Escape`.
- **A press on empty canvas with the select tool always ends the selection**, however it was made. It used to end only one the user had clicked. So after painting a mask, switching to the select tool and pressing on empty canvas, the next stroke of the brush makes a new mask, where it used to refine that one.
- **A selection outlives a rebuild of the canvas**: an update of any annotation of the image, a change of the active or displayed contexts, or the user moving the annotation. One the user had clicked was deselected by each of these. Delete after moving an annotation therefore deletes it now.
- `selectedAnnotationId` is kept when a cell gets another image, two cells swap theirs, a cell is maximised, or the grid is resized, and when the annotator unmounts. Solid kept or cleared it depending on the order its effects ran in.
- **Delete and Backspace leave the selected annotation alone while no cell shows its image.**
- Deleting the annotation the canvas marks clears `selectedAnnotationId`, unless your code has already selected another. "Select the next, delete this one" used to lose the new selection.
- A multi-selection is made again of the new objects after a rebuild, ends when your code selects an annotation, and ends when its annotations turn read-only; Delete used to delete them all the same.
- Selecting a mask with `maskStyle.selectedFill` set keeps it selected; drawing it in that colour used to deselect it.

For a host that uses the parts directly: `mapKeyEventToActions` reads an optional `isSelectedAnnotationShown`, and `ToolCallbacks` has an optional `getSelectedAnnotationId`. Without the latter, `SelectTool` works as before.
