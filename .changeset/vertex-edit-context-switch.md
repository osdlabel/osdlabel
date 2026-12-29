---
'osdlabel': minor
'@osdlabel/fabric-annotations': minor
'@osdlabel/solid': minor
'@osdlabel/react': minor
---

**Behaviour change: Delete and Backspace leave the selected annotation alone when it is outside the active context.** That includes one a host selected with `setSelectedAnnotation`, and any annotation while no context is active; both used to be deleted. `actions.deleteAnnotation` still deletes any annotation.

This is part of a fix for vertex editing (#271). Changing the active context while a polygon or polyline was in vertex-edit mode left it in that mode, so Delete still took a vertex off it although it was read-only by then. Editing now ends when the shape comes back read-only, and no key edits a shape that is off the canvas.

For a host that calls these directly: `mapKeyEventToActions` reads an optional `selectedAnnotationContextId`, and React's `useKeyboard` takes an optional last argument, `getAnnotationContextId`. Without them, both delete whatever is selected, as before.
