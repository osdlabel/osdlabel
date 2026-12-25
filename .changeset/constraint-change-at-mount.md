---
'@osdlabel/solid': minor
'@osdlabel/react': minor
---

`onConstraintChange` is called at the same times in both bindings: once after the annotator has mounted, always, and then each time the status changes. **Behaviour changes:**

- **Solid now makes the call after mounting**, which it did not. React made it for `<Annotator>`, and for an `<AnnotatorProvider>` whose children set something up; it now makes it for every annotator.
- **Neither binding calls it when the status is the same by value.** Both used to call it after every write to the annotations or contexts, such as moving a shape. If you used it as a signal that anything changed, use `onAnnotationsChange`.
- In React that call is made as before, synchronously with the mounting, in one call that includes what children set up in their mount effects. There is one under `<StrictMode>` too, where there were two, and an `<Activity>` that shows the annotator again makes none unless the status changed while it was hidden.
- In Solid the call comes in a microtask, and includes what children set up in their bodies, in `onMount`, or in a microtask they queue then. **A child's setup in `onMount` used to be reported synchronously, and is now reported a microtask later.** An annotator removed before that makes no call.
