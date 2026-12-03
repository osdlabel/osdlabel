---
'@osdlabel/solid': minor
'@osdlabel/react': minor
---

`<Annotator>` can hide its status bar and rename "Context" (#250).

- `showStatusBar` (default `true`): pass `false` to leave the status bar out; the viewer takes its height. Keyboard shortcuts and context cycling work as before. The FPS counter lives in the status bar, so `showFps` has no effect while it is hidden.
- `contextLabel` (default `'Context'`): the word for an annotation context, without the colon. It labels both the status bar (`Context: …`) and the context switcher (`Context:`), for hosts whose own domain uses "context" for something else. An empty string drops the label from both.
- `noContextLabel` (default `'No context'`): what the status bar shows when no context is active.

`StatusBar`, for hosts that compose it themselves, takes `contextLabel` and `noContextLabel` too.
