---
'@osdlabel/solid': minor
'@osdlabel/react': minor
'osdlabel': minor
---

A host can create the annotator's store and keep it (#229). `createAnnotatorStore({ initialAnnotations, getInitialCellTransform })`, from either binding, makes a store that `<Annotator store={store}>` and `<AnnotatorProvider store={store}>` show and edit. Read it and call its `actions` from anywhere: a data layer, a header outside the annotator, a websocket handler. The annotations, grid, view transforms, tool, contexts and selection stay when the annotator unmounts, and are there when it mounts again. Imported from `@osdlabel/react/state` or `@osdlabel/solid/state` it needs no DOM, so host logic can be tested in plain Node. See "Owning the store" in the State & Hooks guide.

- In React the store has `getSnapshot`, `subscribe` and `getConstraintStatus`, as `useAnnotator().store` does. In Solid it has the three states as Solid stores and `constraintStatus()`; it needs no owner and no disposal.
- Pass `initialAnnotations` and `getInitialCellTransform` to `createAnnotatorStore`. Given to the annotator beside `store` they are ignored, with a warning. TypeScript does not refuse them there, so that `ComponentProps<typeof Annotator>` stays a type you can extend and `Omit` from; for the stricter check, type your own wrapper with `AnnotatorWithStoreProps` or `AnnotatorProviderWithStoreProps`.
- **Do not mount two annotators on one store at once.** You get a warning, and it does not work: each keyboard shortcut acts twice, and one annotator's `contexts` replace the other's.
- What the user is in the middle of as the annotator unmounts, a brush stroke or a shape being dragged, is discarded.
- **Known gap:** after a remount the store still has the selection, but the new canvas does not mark it. Delete removes that annotation, and a brush stroke is added to it if it is a mask. Call `actions.setSelectedAnnotation(null)` before mounting to avoid it.

**What changes without a `store`:**

- `store` is a new prop. A wrapper that spreads a `store` prop of its own, such as a Redux store, onto `<Annotator>` or `<AnnotatorProvider>` now gets a `TypeError` where the prop used to be ignored, and no longer compiles; nor does an interface that extends `ComponentProps<typeof Annotator>` and declares a `store` of another type. Take it out of what you spread, or `Omit` it from what you extend. `AnnotatorProps` and `AnnotatorProviderProps` have no `store`.
- Solid no longer calls `onAnnotationsChange` for a write that a component under the annotator makes as the annotator is torn down with its root. React never did.
- Solid no longer writes an edit still held as the annotator unmounts (a shape or a selection being moved, scaled or rotated, or a vertex being dragged) to the annotator's state. `onAnnotationsChange` was never called for it, so only code that kept hold of `annotationState` from `useAnnotator()` could see it. React never wrote it.

**Deprecated**, still exported and working, in favour of `createAnnotatorStore`: Solid's `createAnnotationStore`, `createUIStore`, `createContextStore`, `createConstraintStatus` and `createActions`, and React's `annotationReducer`, `uiReducer`, `contextReducer` and `createActions`. If your lint has `no-deprecated` on, it will now report them.

`enableObjectModifiedCommits` takes an optional `shouldIgnoreEdit`, asked as Fabric reports an edit, for a host that drives the canvas itself and wants to drop one that ends only because it is tearing down.
