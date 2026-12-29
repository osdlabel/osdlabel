---
'osdlabel': minor
'@osdlabel/solid': minor
'@osdlabel/react': minor
---

The core of osdlabel can be imported without a DOM, so a host's Node tests and server code can use annotation state, reducers and serialization without loading OpenSeadragon. Every existing import keeps working and gives the same functions and classes.

- New entry point `osdlabel/core`: the types, IDs, initial state, reducers, constraints, `serialize` / `serializeDocument` / `deserialize`, schemas, keyboard mapping, decoration providers, geometry math and mask codecs that `osdlabel` exports. It loads neither Fabric nor OpenSeadragon. `osdlabel` exports the same values, so `instanceof SerializationError` holds across the two. It also resolves under TypeScript's older `moduleResolution: node`.
- `@osdlabel/react/state`, `@osdlabel/react/hooks`, `@osdlabel/solid/state` and `@osdlabel/solid/hooks` can be imported in plain Node: they no longer load OpenSeadragon. They do load Fabric, which needs no DOM for what they use it for. The main entries of both bindings, and their `/components`, still need a browser.
- `@osdlabel/solid`: rendering `AnnotatorProvider` or `useKeyboard` on a server no longer throws `window is not defined` when the render is cleaned up.
