---
'osdlabel': minor
'@osdlabel/validation': minor
'@osdlabel/solid': minor
'@osdlabel/react': minor
---

Annotations can be saved as a versioned document, and a host's own annotation fields can be kept on load. A host that does neither need change nothing: `serialize` returns the same bare array, `deserialize` has the same signature and reads that array as before and always will, and the one visible difference is the wording of one error (below).

- `serializeDocument(state, options?)` returns `{ format: 'osdlabel-annotations', version: 1, annotations }`, where `annotations` is what `serialize` returns for the same arguments. `deserialize` reads this or a bare array, under the same checks and mask limits. It refuses another `format`, a `version` newer than it reads, or a malformed envelope with a `SerializationError` that says which, before it looks at any annotation, and ignores envelope fields it does not know, which are therefore lost when the document is loaded and saved again. **osdlabel 0.25.0 and older cannot read this document**, so upgrade every reader before you write one.
- `deserializeWithExtensions(doc, { extensionSchema })` is `deserialize` for annotations with fields of the host's own: it validates and keeps those at the top level of an annotation, and adds them to the result's type. It takes any synchronous Standard Schema (Valibot, Zod, ArkType), and refuses to run without one. `deserialize` drops a field osdlabel does not know, without an error, as before.
- Different for existing hosts: an object that is neither an array nor a versioned document (`{}`, a `Map`, a `Date`) is refused by `deserialize` with a `SerializationError` as before, but the message now says what is wrong with its `format`, where it said `Invalid type: Expected Array but received Object` (or `Map`, `Date`).
- New exports: `serializeDocument`, `deserializeWithExtensions`, `AnnotationDocumentSchema` (whether a release can read a versioned document, without loading it), `ANNOTATION_DOCUMENT_FORMAT`, `ANNOTATION_DOCUMENT_VERSION` and the types `AnnotationDocument`, `DeserializeExtensionOptions`, `ExtensionSchema` and `ExtensionSchemaIssue`, from `osdlabel` and both bindings; the schema and the two constants from `@osdlabel/validation` too.
