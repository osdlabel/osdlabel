---
'osdlabel': minor
'@osdlabel/solid': minor
'@osdlabel/react': minor
---

A cell's view transform can be set absolutely, and a host can give each image a stored orientation (#256).

- `actions.setCellTransform(cellIndex, transform)` and `actions.setActiveImageTransform(transform)` set any of `rotation`, `flippedH`, `flippedV`, `exposure`, `contrast` and `inverted` in one store write; fields left out keep their value. Rotation snaps to a multiple of 90 in [0, 360), exposure and contrast clamp to [-1, 1], and non-finite values are ignored. Flip flags are stored as given: `{ flippedH, flippedV, rotation: 0 }` renders like `{ rotation: 180 }`, and `{ flippedV, rotation: 0 }` like `{ flippedH, rotation: 180 }`.
- `getInitialCellTransform(imageId)` on `<Annotator>` / `AnnotatorProvider`: a cell given a different image starts at the returned transform (merged over `DEFAULT_CELL_TRANSFORM`) in the same write as the assignment, whether from the filmstrip or `actions.assignImageToCell`. The reset button and shortcut (`actions.resetActiveImageView`) return to it instead of the default, and the reset button is shown only while the cell differs from it rather than from the default; `useAnnotator()` exposes it as `activeInitialCellTransform`. Without the prop nothing changes.
- In `osdlabel`, the new `SET_CELL_TRANSFORM` UI action, an optional `transform` on the `ASSIGN_IMAGE_TO_CELL` and `RESET_VIEW` payloads, and `resolveInitialCellTransform` (what those payloads resolve to) and `isSameCellTransform`.
