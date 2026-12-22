---
'osdlabel': minor
'@osdlabel/validation': minor
'@osdlabel/solid': minor
'@osdlabel/react': minor
---

Annotations can be saved as a versioned document, and a host's own annotation fields can be kept on load. Nothing changes for a host that does neither: `serialize` returns the same bare array, and `deserialize` reads it as before and always will.

- `serializeDocument(state, options?)` returns `{ format: 'osdlabel-annotations', version: 1, annotations }`, where `annotations` is what `serialize` returns for the same arguments. `deserialize` reads this or a bare array, under the same checks and mask limits. It refuses another `format`, a `version` newer than it reads, or a malformed envelope with a `SerializationError` that says which, before it looks at any annotation, and ignores envelope fields it does not know. **osdlabel 0.25.0 and older cannot read this document**, so upgrade every reader before you write one.
- `deserialize(doc, { extensionSchema })` validates and keeps the top-level fields a host adds to its annotations, and adds them to the result's type. It takes any synchronous Standard Schema (Valibot, Zod, ArkType). Without it, a field osdlabel does not know is dropped on load without an error, as before.
- An object passed to `deserialize` that is no versioned document is still refused, but its message now says that the document has no `format` rather than that an array was expected.
- New exports: `serializeDocument`, `ANNOTATION_DOCUMENT_FORMAT`, `ANNOTATION_DOCUMENT_VERSION` and the types `AnnotationDocument`, `DeserializeExtensionOptions`, `ExtensionSchema` and `ExtensionSchemaIssue`, from `osdlabel` and both bindings; `AnnotationDocumentSchema` and the two constants from `@osdlabel/validation`.
