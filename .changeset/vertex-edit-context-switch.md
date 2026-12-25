---
'osdlabel': patch
'@osdlabel/fabric-annotations': patch
'@osdlabel/solid': patch
'@osdlabel/react': patch
---

Delete no longer changes or removes an annotation outside the active context (#271). Changing the active context while a polygon or polyline was in vertex-edit mode left it in that mode, so Delete still took a vertex off it although it was read-only by then. Editing now ends when the shape comes back read-only, and no key edits a shape that is off the canvas.

The delete shortcuts also leave the selected annotation alone when it belongs to another context than the active one, for example one a host selected with `setSelectedAnnotation`; they used to delete it. `deleteAnnotation` itself is unchanged. For a host that calls these directly: `mapKeyEventToActions` reads an optional `selectedAnnotationContextId`, and React's `useKeyboard` takes an optional last argument, `getAnnotationContextId`. Without them, both delete whatever is selected, as before.
