---
'osdlabel': minor
'@osdlabel/fabric-annotations': minor
'@osdlabel/solid': minor
'@osdlabel/react': minor
---

There is one source of truth for the selection: while the select tool is on, the canvas marks the annotation `selectedAnnotationId` names, and only what the user does on the canvas is written back to it. Both bindings now behave the same. **Behaviour changes:**

- **What your code selects is marked on the canvas**, and so is a mask just painted, once the select tool is on. Selecting another annotation, or none, moves or removes the mark. The mark used to stay where the user had last clicked, and Delete deleted that annotation instead of the selected one, also after `Escape`. Since the annotation is marked, Shift+click on another now makes a multi-selection of the two, where it used to select the other alone.
- **A selection outlives a rebuild of the canvas**: an update of any annotation of the image, a change of the active or displayed contexts, or the user moving the annotation. One the user had clicked was deselected by each of these. Delete after moving an annotation therefore deletes it now, and the first `Escape` deselects it, where it used to turn the select tool off.
- A press on empty canvas ends a selection the user made or has taken hold of since, as before, now also when the annotation has turned read-only or hidden meanwhile. One made by your code or by the brush outlives it, as before, and now also when it replaced one the user had clicked: such a press used to end your code's selection too.
- `selectedAnnotationId` is kept when a cell gets another image, two cells swap theirs, a cell is maximised, or the grid is resized, and when the annotator unmounts. Solid kept or cleared it depending on the order its effects ran in.
- **Delete and Backspace leave the selected annotation alone while no cell shows its image.** They also leave one that is read-only in the active context, which your code can still select; that is part of the change to the context guard, described in its own entry.
- With the select tool on, deleting the selected annotation from your code clears `selectedAnnotationId`, marked on the canvas or not. It is left alone if you have already selected another: "select the next, delete this one" used to lose the new selection.
- A shape the user pressed on with a drawing tool, whose handles Fabric shows, becomes the selected annotation when the select tool is chosen, if none is selected. Delete deleted it before too, but `selectedAnnotationId` did not name it. If another is selected, that one is marked instead, and Delete deletes that one.
- A multi-selection is made again of the new objects after a rebuild. It ends when your code selects an annotation, also during a drag, and when its annotations turn read-only; Delete used to delete them all the same. When all but one of its annotations are deleted, the one left becomes the selected annotation.
- Selecting a mask with `maskStyle.selectedFill` set keeps it selected; drawing it in that colour used to deselect it.
- An active Fabric object of your own, one without an `id`, gives way when your code selects an annotation.

For a host that uses the parts directly: `mapKeyEventToActions` reads an optional `isSelectedAnnotationShown`, and `ToolCallbacks` has an optional `getSelectedAnnotationId`. Without the latter, `SelectTool` works as before.
