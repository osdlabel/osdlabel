---
'@osdlabel/solid': patch
'@osdlabel/react': patch
---

`onConstraintChange` is now called only when the constraint status changes, in both bindings. **A host that relied on a call at mount no longer gets one**: read `useAnnotator().constraintStatus` for the status to start from.

- React called it once at mount for `<Annotator>`'s own `contexts` (twice or more under `<StrictMode>`); Solid did not. Neither now calls it for what is set up while the annotator mounts, including contexts a child sets in a mount effect or `onMount`, which both used to report.
- It was also called after every edit that touched the annotations or contexts, such as moving a shape, with the same status as before. It is now called only when a tool becomes enabled or disabled, or its count or limit changes.
