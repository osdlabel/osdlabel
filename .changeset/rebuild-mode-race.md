---
'@osdlabel/solid': patch
'@osdlabel/react': patch
---

An annotation rebuild no longer leaves objects in the previous interaction mode when the mode changes while they are being built (#153). `ViewerCell` applied the mode to each object as it was built, but added them to the canvas only once all were ready, so a tool switch in between could leave a shape draggable while painting, or not selectable with the select tool, until the next rebuild. The mode is now applied to all of them together, right before they are added.
