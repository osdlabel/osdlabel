---
'@osdlabel/solid': minor
'@osdlabel/react': minor
---

`onConstraintChange` is called at the same times in both bindings: once after the annotator has mounted, always, and then each time the status changes. **Behaviour changes:**

- **Solid now makes the call after mounting**, which it did not. React made it for `<Annotator>`, and for an `<AnnotatorProvider>` whose children set something up; it now makes it for every annotator.
- **Neither binding calls it when the status is the same by value.** Both used to call it after every write to the annotations or contexts, such as moving a shape. If you used it as a signal that anything changed, use `onAnnotationsChange`.
- The call after mounting comes in a microtask, with the status as it is by then. It includes what children set up as they mount, or in a microtask they queue then, in one call. An annotator removed before that makes none.

In React there is one call after mounting under `<StrictMode>` too, where there were two, and an `<Activity>` that shows the annotator again makes none unless the status changed while it was hidden.
