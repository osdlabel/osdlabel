import type { OsdAnnotation } from './types.js';

/** One problem an {@link ExtensionSchema} found, as Standard Schema reports it. */
export interface ExtensionSchemaIssue {
  readonly message: string;
  /** The keys from the extension fields down to the value at fault. */
  readonly path?: readonly (PropertyKey | { readonly key: PropertyKey })[] | undefined;
}

/**
 * What a schema's `validate` returns: the checked fields, or what is wrong.
 *
 * @inline
 */
type ExtensionSchemaResult<E extends object> =
  | { readonly value: E; readonly issues?: undefined }
  | { readonly issues: readonly ExtensionSchemaIssue[] };

/**
 * A schema for the fields a host adds to its annotations, `E`. It is the part
 * of the {@link https://standardschema.dev | Standard Schema} v1 interface
 * `deserialize` uses, so a Valibot, Zod or ArkType object schema is one as it
 * stands. Its validation must be synchronous.
 */
export interface ExtensionSchema<E extends object> {
  readonly '~standard': {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (
      value: unknown,
    ) => ExtensionSchemaResult<E> | Promise<ExtensionSchemaResult<E>>;
  };
}

/** The fields the library owns. A field added to `OsdAnnotation` must be added here. */
const LIBRARY_FIELDS = {
  id: true,
  geometry: true,
  toolType: true,
  label: true,
  createdAt: true,
  updatedAt: true,
  imageId: true,
  contextId: true,
  rawAnnotationData: true,
} as const satisfies Record<keyof OsdAnnotation, true>;

const LIBRARY_FIELD_NAMES: ReadonlySet<string> = new Set(Object.keys(LIBRARY_FIELDS));

/**
 * The fields of a document entry the library does not own. `__proto__`, which
 * `JSON.parse` makes an ordinary key, is left out: assigning it would set the
 * prototype instead.
 */
function hostFieldsOf(entry: object): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(entry)) {
    if (key !== '__proto__' && !LIBRARY_FIELD_NAMES.has(key)) fields[key] = value;
  }
  return fields;
}

/** Where an issue is, as `" at review.score"`, or nothing when it names no key. */
function locationOf(issue: ExtensionSchemaIssue): string {
  if (!issue.path || issue.path.length === 0) return '';
  const keys = issue.path.map((item) => String(typeof item === 'object' ? item.key : item));
  return ` at ${keys.join('.')}`;
}

/**
 * `annotation` with the host fields of `entry`, the document entry it was
 * validated from, as `schema` returns them. The annotation is what the
 * library's own schema produced, and none of its fields can be replaced.
 *
 * Throws an `Error` naming the annotation when the schema refuses the fields
 * (its `cause` is then every issue the schema reported), throws, is
 * asynchronous, or returns something that is not extension fields.
 */
export function withHostFields(
  annotation: OsdAnnotation,
  entry: object,
  schema: ExtensionSchema<object>,
): OsdAnnotation {
  const refuse = (problem: string, cause?: unknown): Error =>
    new Error(`Annotation "${annotation.id}" ${problem}`, { cause });

  let result: ReturnType<ExtensionSchema<object>['~standard']['validate']>;
  try {
    result = schema['~standard'].validate(hostFieldsOf(entry));
  } catch (err) {
    throw refuse(
      `could not be checked, because its extensionSchema threw: ` +
        `${err instanceof Error ? err.message : String(err)}`,
      err,
    );
  }
  if (result instanceof Promise) {
    // Nobody will await it, so a rejection would surface as an unhandled one.
    result.catch(() => undefined);
    throw refuse('could not be checked, because its extensionSchema is asynchronous');
  }
  if (result.issues) {
    const [first] = result.issues;
    throw refuse(
      `does not match extensionSchema${first ? `${locationOf(first)}: ${first.message}` : ''}`,
      result.issues,
    );
  }

  const fields: unknown = result.value;
  if (typeof fields !== 'object' || fields === null || Array.isArray(fields)) {
    throw refuse('could not be extended, because its extensionSchema did not return an object');
  }
  const owned = Object.keys(fields).find((key) => LIBRARY_FIELD_NAMES.has(key));
  if (owned !== undefined) {
    throw refuse(
      `could not be extended, because its extensionSchema returned "${owned}", a field ` +
        `osdlabel owns`,
    );
  }
  return { ...annotation, ...fields };
}
