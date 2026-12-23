// Internal to the workspace, so it is imported by path rather than exported
// from `@osdlabel/validation` for everyone.
import { kindOf, plainText } from '@osdlabel/validation/schemas/describe';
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
 * `deserializeWithExtensions` uses, so a Valibot, Zod or ArkType object schema is one as it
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

/** The most of an annotation's id, of another library's message and of one path key a refusal quotes. */
const ID_LENGTH = 100;
const MESSAGE_LENGTH = 200;
const PATH_KEY_LENGTH = 32;
const PATH_KEYS = 8;

/** A key of an issue's path, or `?` for an item that names none. */
function pathKey(item: unknown): string {
  const key: unknown =
    typeof item === 'object' && item !== null ? (item as { readonly key?: unknown }).key : item;
  const names = typeof key === 'string' || typeof key === 'number' || typeof key === 'symbol';
  return names ? plainText(String(key), PATH_KEY_LENGTH) : '?';
}

/**
 * An issue as a refusal ends with it: `" at review.score: Invalid type"`, or
 * as much of that as it holds. The schema is the host's, so nothing about what
 * it reports is taken for granted, and its text may quote the document.
 */
function describeIssue(issue: unknown): string {
  if (typeof issue !== 'object' || issue === null) return '';
  const { message, path } = issue as { readonly message?: unknown; readonly path?: unknown };
  const keys: readonly unknown[] = Array.isArray(path) ? path : [];
  const shown = keys.slice(0, PATH_KEYS).map(pathKey);
  if (keys.length > PATH_KEYS) shown.push('…');
  return (
    (shown.length > 0 ? ` at ${shown.join('.')}` : '') +
    (typeof message === 'string' ? `: ${plainText(message, MESSAGE_LENGTH)}` : '')
  );
}

/** A thrown value's text. It may be anything, even a value that throws when read. */
function describeThrown(thrown: unknown): string {
  try {
    return plainText(
      thrown instanceof Error ? String(thrown.message) : String(thrown),
      MESSAGE_LENGTH,
    );
  } catch {
    return 'a value with no string form';
  }
}

/** The host fields a schema returned, or why there are none. */
type Outcome =
  | { readonly fields: Readonly<Record<string, unknown>> }
  | { readonly problem: string; readonly cause?: unknown };

function outcomeOf(result: unknown): Outcome {
  if (typeof result !== 'object' || result === null) {
    return {
      problem:
        `could not be checked, because its extensionSchema's validate returned ` +
        `${kindOf(result)}, not a result`,
    };
  }
  const { value, issues } = result as { readonly value?: unknown; readonly issues?: unknown };
  if (issues !== undefined) {
    const first: unknown = Array.isArray(issues) ? issues[0] : undefined;
    return { problem: `does not match extensionSchema${describeIssue(first)}`, cause: issues };
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return {
      problem: `could not be extended, because its extensionSchema returned ${kindOf(value)}, not an object`,
    };
  }

  const fields: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(value)) {
    if (LIBRARY_FIELD_NAMES.has(key)) {
      return {
        problem:
          `could not be extended, because its extensionSchema returned "${key}", a field ` +
          `osdlabel owns`,
      };
    }
    // Kept as a key, it would become the prototype of whatever a host later
    // copies the annotation into with `Object.assign`.
    if (key !== '__proto__') fields[key] = field;
  }
  return { fields };
}

/**
 * The schema in `options`, or a `TypeError` when there is none that can
 * validate. A schema may be a function, as ArkType's are, so only its
 * `validate` says whether it is one.
 */
export function requireExtensionSchema<E extends object>(
  options: { readonly extensionSchema?: ExtensionSchema<E> | null | undefined } | null | undefined,
): ExtensionSchema<E> {
  const schema = options?.extensionSchema;
  const standard: { readonly validate?: unknown } | null | undefined = schema?.['~standard'];
  if (schema && typeof standard?.validate === 'function') return schema;
  throw new TypeError(
    `deserializeWithExtensions needs an extensionSchema that implements Standard Schema, got ` +
      `${kindOf(schema)}; to read a document without one, use deserialize`,
  );
}

/**
 * `annotation` with the host fields of `entry`, the document entry it was
 * validated from, as `schema` returns them. The annotation is what the
 * library's own schema produced, and none of its fields can be replaced but
 * `metadata`, which its type does not have.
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
    new Error(`Annotation "${plainText(annotation.id, ID_LENGTH)}" ${problem}`, { cause });

  let result: unknown;
  try {
    result = schema['~standard'].validate(hostFieldsOf(entry));
  } catch (err) {
    throw refuse(
      `could not be checked, because its extensionSchema threw: ${describeThrown(err)}`,
      err,
    );
  }
  if (result instanceof Promise) {
    // Nobody will await it, so a rejection would surface as an unhandled one.
    result.catch(() => undefined);
    throw refuse('could not be checked, because its extensionSchema is asynchronous');
  }

  let outcome: Outcome;
  try {
    outcome = outcomeOf(result);
  } catch (err) {
    throw refuse(
      `could not be extended, because reading what its extensionSchema returned threw: ` +
        `${describeThrown(err)}`,
      err,
    );
  }
  if ('problem' in outcome) throw refuse(outcome.problem, outcome.cause);
  return { ...annotation, ...outcome.fields };
}
