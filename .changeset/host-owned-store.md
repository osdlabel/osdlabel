---
'@osdlabel/solid': minor
'@osdlabel/react': minor
---

A host can create the annotator's store and keep it (#229). `createAnnotatorStore({ initialAnnotations, getInitialCellTransform })`, from either binding, makes a store that `<Annotator store={store}>` and `<AnnotatorProvider store={store}>` show and edit. Read it and call its `actions` from anywhere: a data layer, a header outside the annotator, a websocket handler. The annotations, grid, view transforms, tool, contexts and selection stay when the annotator unmounts, and are there when it mounts again. Imported from `@osdlabel/react/state` or `@osdlabel/solid/state` it needs no DOM, so host logic can be tested in plain Node. See "Owning the store" in the State & Hooks guide.

- In React the store has `getSnapshot`, `subscribe` and `getConstraintStatus`, as `useAnnotator().store` does. In Solid it has the three states as Solid stores and `constraintStatus()`; it needs no owner and no disposal.
- Without a `store` prop nothing changes. The prop is new, though: a wrapper that spreads a `store` prop of its own, such as a Redux store, onto `<Annotator>` now gets a `TypeError` where the prop used to be ignored. Take it out of what you spread.
- `AnnotatorProps` and `AnnotatorProviderProps` are as they were. `AnnotatorWithStoreProps` and `AnnotatorProviderWithStoreProps` are the props with a store, which exclude `initialAnnotations` and `getInitialCellTransform`: those go to `createAnnotatorStore`. The components take either, so `ComponentProps<typeof Annotator>` is now a union, which an `interface` cannot extend; extend `AnnotatorProps` instead.

**Deprecated**, still exported and working, in favour of `createAnnotatorStore`: Solid's `createAnnotationStore`, `createUIStore`, `createContextStore`, `createConstraintStatus` and `createActions`, and React's `annotationReducer`, `uiReducer`, `contextReducer` and `createActions`.

React's `<Annotator>` no longer makes the first context active again when an `<Activity>` that hid it shows it.
