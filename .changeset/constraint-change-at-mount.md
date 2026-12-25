---
'@osdlabel/solid': minor
'@osdlabel/react': minor
---

`onConstraintChange` is called at the same times in both bindings. Two **behaviour changes**:

- **Solid now calls it once after mounting**, as React does, when what was set up while mounting (`<Annotator>`'s `contexts` with an image shown, or a child's own setup) leaves a status other than the one an annotator starts with. It used to report only later changes, or a child's setup in `onMount`.
- **Neither binding calls it when the status is the same by value.** Both used to call it after every write to the annotations or contexts, such as moving a shape, and React at mount even with every tool still disabled. If you used it as a signal that anything changed, use `onAnnotationsChange`.

React's repeated calls at mount under `<StrictMode>` are gone.
