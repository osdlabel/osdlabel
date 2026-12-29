---
'osdlabel': minor
'@osdlabel/solid': minor
'@osdlabel/react': minor
---

**Behaviour change:** the annotator keeps a copy of what a host passes in, and leaves the host's own object alone. This covers `loadAnnotations`, `initialAnnotations`, `addAnnotation`, `updateAnnotation`, `updateAnnotations`, `setContexts` and `setDisplayedContexts` (and `<Annotator>`'s `contexts`), and the same on a store made with `createAnnotatorStore`, which copies its `initialAnnotations` too.

**If you save the object you loaded, change that: save from `onAnnotationsChange` or from the annotator's state (`serialize(annotationState)`).** In Solid, the annotator used the object given to `loadAnnotations` as its own state, so the user's edits appeared in it, and a host could save that same object. It no longer changes, so saving it now writes the document as it was loaded, without the edits and without an error.

- In Solid, two annotators loaded from one object shared their edits. They no longer do.
- In React, those objects were deeply frozen, so the host's own next change to one threw. They are no longer frozen.
- In both, changing an object after passing it in has no effect; pass it again to apply the change. Contexts in a Solid store are the one exception, below.
- An annotation that came from the annotator (its state, or `onAnnotationsChange`) is recognised when it is passed back and is not copied. Loading the current annotations with one of them replaced redraws only the image that one is on, and decodes no unchanged mask again. Neither does giving the annotator your own object a second time: contexts and displayed contexts equal to the current ones, by value, are no change at all, and loading a document equal to the current annotations redraws nothing, though it still calls `onAnnotationsChange`.
- A `Date`, a class instance or anything else that is not a plain object, an array, a `Map` or a `Set` is passed on as it is, and the annotator cannot tell whether you changed one in place. Contexts or a document holding one therefore count as changed, unless you pass the very same array or document as before.
- An object that holds a reference to itself is refused with an error, and nothing is written.
- An image or an annotation in `loadAnnotations` or `initialAnnotations` that is not an object, such as the `undefined` that `{ [imageId]: saved[imageId] }` gives when nothing is saved, is left out. `annotationState.byImage` used to hold a key for it, and an `undefined` or `null` annotation then broke the canvas and the counts. `setContexts` and `loadAnnotations` given `undefined` or `null` altogether still throw, now with a message that says so and before anything is written.

**If you use Solid and keep annotations or contexts in a store of your own:**

- **An effect that calls `loadAnnotations`, or `store.actions.loadAnnotations` of a store you own, must do nothing else that can run it again.** Every call now drops the edits that are not in the object you pass, even when it is the same object as before: that object used to hold the user's edits, and no longer does. Take an effect that calls both `setContexts(store.contexts)` and `loadAnnotations(store.doc)`: when you replace the contexts, it runs again, and everything the user drew is lost, without an error. Put `loadAnnotations` in an effect of its own.
- **Annotations: change them through an action, not in your store.** A write into a document after `loadAnnotations(store.doc)`, `initialAnnotations={store.doc}` or `addAnnotation(store.annotation)` used to appear in the annotator, because the two were one object. It no longer does, and there is no error; and an effect that calls `loadAnnotations(store.doc)` does not run again for it, as it did not before. Use `actions.updateAnnotation(id, imageId, patch)`, or load the current annotations with one added or replaced: both keep what the user has drawn. Do not mirror the document both ways, with an effect that reads all of it and an `onAnnotationsChange` that writes into it: that can loop, and can lose an edit.
- **Contexts: pass what you read from your store.** Contexts and displayed context ids read from a Solid store (`store.contexts`, or an array of its items) are not copied. A write you make there, such as `setStore('contexts', 0, 'tools', 0, 'maxCount', 1)`, still reaches the annotator at once, as before, and still does not run your effect again. Contexts you took from `unwrap`, or the array you created the store from, may be copied, and are then no longer followed. `<Annotator>` still reads its `contexts` prop once: writes into those contexts are followed, a new array or a context added to the list is not.

The "What you load stays yours" section of the Serialization guide has the code.

An annotation or image whose id is the name of something every object inherits, such as `constructor`, `toString` or `__proto__`, is now stored, updated and deleted like any other. To that end `annotationState.byImage` and the maps in it have no prototype, as those `deserialize` returns have none: use `Object.hasOwn(map, id)`, not `map.hasOwnProperty(id)`.
