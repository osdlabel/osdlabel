---
'osdlabel': patch
'@osdlabel/solid': patch
'@osdlabel/react': patch
---

The annotator keeps a copy of what a host passes in, and leaves the host's own object alone. This covers `loadAnnotations`, `initialAnnotations`, `addAnnotation`, `updateAnnotation`, `updateAnnotations`, `setContexts` and `setDisplayedContexts` (and `<Annotator>`'s `contexts`).

- In Solid, the annotator used the object given to `loadAnnotations` as its state, so later edits changed the host's document, and two annotators loaded from one document shared their edits.
- In React, those objects were deeply frozen, so the host's own next change to one threw. They are no longer frozen.
- In both, changing the object after passing it in no longer has any effect; pass it again to apply a change. Loading the same object again redraws the annotations.

A mask's payload is one string and is not copied, so large masks cost nothing here. `Date`s and class instances in a host's own annotation fields are passed on as they are.
