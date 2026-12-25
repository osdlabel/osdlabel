/** The value behind a framework's proxy (Solid's store proxies), or the value itself. */
export type ToRaw = (value: object) => object;

const asIs: ToRaw = (value) => value;

/**
 * The annotations the reducers have put into a state, with their geometry,
 * payload and style. Every write replaces an annotation and none changes one,
 * so one of these can be used again as it is: see {@link copyAnnotation}.
 */
const stored = new WeakSet<object>();

/**
 * A deep copy of a value the host handed to a store: plain objects, arrays,
 * `Map`s and `Set`s, all the way down. An object met twice is copied once; one
 * that holds itself throws, since no annotation holding it could be saved.
 *
 * Without it the store takes the host's own object for its state. Solid then
 * writes later edits into it, and a second store given the same object shares
 * them; Immer freezes it, so the host's own next write to it throws.
 *
 * An object without a prototype stays without one: `deserialize` returns such
 * maps so that an id like `constructor` finds nothing it was not given.
 *
 * Strings are shared, not copied. Anything else, such as a `Date` or a class
 * instance in a host's own annotation field, is passed on as it is: neither
 * store writes into or freezes those.
 */
export function copyHostValue<T>(value: T, toRaw: ToRaw = asIs): T {
  return copy(value, toRaw, new Map()) as T;
}

/** Stands for the copy of an object while what is in it is being copied. */
const UNFINISHED = Symbol('unfinished');

function copy(value: unknown, toRaw: ToRaw, copies: Map<object, unknown>): unknown {
  if (typeof value !== 'object' || value === null) return value;
  const source = toRaw(value);
  const known = copies.get(source);
  if (known === UNFINISHED) {
    throw new TypeError(
      'osdlabel: an object passed to the annotator holds a reference to itself, which cannot be stored',
    );
  }
  if (known !== undefined) return known;
  copies.set(source, UNFINISHED);
  const result = copyContents(source, (item) => copy(item, toRaw, copies));
  copies.set(source, result);
  return result;
}

function copyContents(source: object, copyItem: (item: unknown) => unknown): unknown {
  if (Array.isArray(source)) return source.map((item) => copyItem(item));
  if (source instanceof Map) {
    return new Map([...source].map(([key, item]) => [copyItem(key), copyItem(item)] as const));
  }
  if (source instanceof Set) return new Set([...source].map(copyItem));
  if (!isPlainObject(source)) return source;
  const result = shallowCopy(source);
  for (const key of Object.keys(result)) result[key] = copyItem(result[key]);
  return result;
}

/**
 * {@link copyHostValue} for an annotation, or a patch of one, that keeps what a
 * state already holds: an annotation the reducers stored is returned as it is,
 * and so are the geometry, the payload and the style of one the host has
 * spread into a new object.
 *
 * A host that merges by loading the current state back with one annotation
 * changed then replaces that one alone. Nothing downstream sees the others
 * change, and no mask is decoded again: that is keyed on its payload's identity.
 *
 * @param held The annotation the state has under this id. It is returned if
 *   `value` equals it, and else lends the fields that are equal, so a host that
 *   passes the same object twice changes nothing the second time either.
 */
export function copyAnnotation<T extends object>(
  value: T,
  toRaw: ToRaw = asIs,
  held?: object | undefined,
): T {
  const source = toRaw(value);
  if (stored.has(source)) return source as T;
  const copies = new Map<object, unknown>([[source, UNFINISHED]]);
  const result = shallowCopy(source);
  const heldFields = held as Readonly<Record<string, unknown>> | undefined;
  for (const key of Object.keys(result)) {
    const field = result[key];
    if (typeof field !== 'object' || field === null) continue;
    const raw = toRaw(field);
    if (heldFields && Object.hasOwn(heldFields, key) && isSame(heldFields[key], raw, toRaw)) {
      result[key] = heldFields[key];
      continue;
    }
    if (stored.has(raw)) {
      result[key] = raw;
      continue;
    }
    const copied = copy(raw, toRaw, copies) as object;
    if (copied !== raw) stored.add(copied);
    result[key] = copied;
  }
  if (heldFields && hasSameFields(heldFields, result)) return held as T;
  return markStored(result) as T;
}

/**
 * Whether what a host passes equals what the state holds, by value: primitives
 * by `Object.is`, arrays, `Map`s and `Set`s item by item in order, plain objects
 * by their own keys in any order, and anything else, such as a `Date`, only if it
 * is the same object. It stops at the first difference, and is as deep as `held` at most,
 * so an object of the host's that holds itself is no danger.
 */
export function isSameHostValue(held: unknown, value: unknown): boolean {
  return isSame(held, value, asIs);
}

function isSame(held: unknown, value: unknown, toRaw: ToRaw): boolean {
  if (Object.is(held, value)) return true;
  if (typeof held !== 'object' || typeof value !== 'object' || !held || !value) return false;
  const source = toRaw(value);
  if (source === held) return true;
  if (Array.isArray(held) || Array.isArray(source)) {
    return (
      Array.isArray(held) &&
      Array.isArray(source) &&
      held.length === source.length &&
      held.every((item, index) => isSame(item, source[index], toRaw))
    );
  }
  if (held instanceof Map || held instanceof Set) {
    const isSameKind = held instanceof Map ? source instanceof Map : source instanceof Set;
    return isSameKind && isSame([...held], [...(source as Iterable<unknown>)], toRaw);
  }
  if (!isPlainObject(held) || !isPlainObject(source)) return false;
  const left = held as Record<string, unknown>;
  const right = source as Record<string, unknown>;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && isSame(left[key], right[key], toRaw))
  );
}

/** Whether two objects have the same own keys, each holding the same thing. */
function hasSameFields(
  a: Readonly<Record<string, unknown>>,
  b: Readonly<Record<string, unknown>>,
): boolean {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && Object.is(a[key], b[key]))
  );
}

/** Records an annotation a reducer built, so that a host can pass it back. */
export function markStored<T extends object>(annotation: T): T {
  stored.add(annotation);
  return annotation;
}

function isPlainObject(value: object): boolean {
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** Its own enumerable properties, `__proto__` as data like any other, and its lack of a prototype. */
function shallowCopy(value: object): Record<string, unknown> {
  return Object.getPrototypeOf(value) === null
    ? (Object.assign(Object.create(null), value) as Record<string, unknown>)
    : { ...value };
}
