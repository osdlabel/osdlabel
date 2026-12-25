---
'osdlabel': minor
'@osdlabel/solid': minor
'@osdlabel/react': minor
---

**Behaviour change:** the annotator keeps a copy of what a host passes in, and leaves the host's own object alone. This covers `loadAnnotations`, `initialAnnotations`, `addAnnotation`, `updateAnnotation`, `updateAnnotations`, `setContexts` and `setDisplayedContexts` (and `<Annotator>`'s `contexts`).

**If you save the object you loaded, change that: save from `onAnnotationsChange` or from the annotator's state (`serialize(annotationState)`).** In Solid, the annotator used the object given to `loadAnnotations` as its own state, so the user's edits appeared in it, and a host could save that same object. It no longer changes, so saving it now writes the document as it was loaded, without the edits and without an error.

- In Solid, two annotators loaded from one object shared their edits. They no longer do.
- In React, those objects were deeply frozen, so the host's own next change to one threw. They are no longer frozen.
- In both, changing an object after passing it in has no effect; pass it again to apply the change.
- An annotation that came from the annotator (its state, or `onAnnotationsChange`) is recognised when it is passed back and is not copied. Loading the current annotations with one of them replaced redraws only the image that one is on, and decodes no unchanged mask again. Neither does giving the annotator your own object a second time: contexts and displayed contexts equal to the current ones, by value, are no change at all, and loading a document equal to the current annotations redraws nothing, though it still calls `onAnnotationsChange`.
- A `Date`, a class instance or anything else that is not a plain object, an array, a `Map` or a `Set` is passed on as it is, and the annotator cannot tell whether you changed one in place. Contexts or a document holding one therefore count as changed, unless you pass the very same array or document as before.
- An object that holds a reference to itself is refused with an error, and nothing is written.

An annotation or image whose id is the name of something every object inherits, such as `constructor`, `toString` or `__proto__`, is now stored, updated and deleted like any other. To that end `annotationState.byImage` and the maps in it have no prototype, as those `deserialize` returns have none: use `Object.hasOwn(map, id)`, not `map.hasOwnProperty(id)`.
