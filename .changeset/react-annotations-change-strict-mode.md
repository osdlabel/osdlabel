---
'@osdlabel/react': patch
---

`onAnnotationsChange` is no longer called when nothing has changed: under `<StrictMode>` it was called once at mount with the initial annotations, and an `<Activity>` that hid and revealed the annotator called it again. Nor does it report an older state after a newer one: when a child loaded annotations as it mounted under `<StrictMode>`, the callback was first given an empty list. A change made while an `<Activity>` hides the annotator is reported once, when it is shown again.
