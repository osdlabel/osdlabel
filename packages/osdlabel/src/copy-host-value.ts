/** The value behind a framework's proxy (Solid's store proxies), or the value itself. */
export type ToRaw = (value: object) => object;

const asIs: ToRaw = (value) => value;

/**
 * Whether a store of the framework owns an object, which it knows by the mark
 * the store leaves on it. The host then changes the object through that store,
 * and whoever reads it is told.
 */
export type IsStoreOwned = (value: object) => boolean;

const never: IsStoreOwned = () => false;

/**
 * How a copy that is held compares with what a host passes.
 *
 * `unknown` is for what looks equal but holds something that is neither a plain
 * object, an array, a `Map` nor a `Set`, such as a class instance or a `Date`.
 * Those are not copied, so the host may have changed one in place since, and
 * there is nothing to compare it with.
 */
type Comparison = 'equal' | 'unknown' | 'different';

/**
 * The annotations the reducers have put into a state, with their geometry,
 * payload and style. Every write replaces an annotation and none changes one,
 * so one of these can be used again as it is: see {@link copyAnnotation}.
 */
const stored = new WeakSet<object>();
/** Those of {@link stored} that hold something that was not copied. */
const storedUncopied = new WeakSet<object>();

/**
 * What a held value or annotation was copied from, for telling whether the host
 * passes the very same object again. Weak both ways: it keeps neither alive.
 */
const sources = new WeakMap<object, WeakRef<object>>();
/** The copy last made of an object, for a caller that cannot tell what is held. */
const lastCopies = new WeakMap<object, object>();

/** Records that `copied` came from `source`; see {@link isCopyOf}. */
export function recordSource(copied: object, source: object): void {
  sources.set(copied, new WeakRef(source));
}

/** Whether `held` was last copied from `source` itself, not from one that is equal. */
export function isCopyOf(held: object | undefined, source: object): boolean {
  return held !== undefined && sources.get(held)?.deref() === source;
}

/** What a state holds as it was given, because a store owns it; see {@link updateHostValue}. */
const adopted = new WeakSet<object>();

/** One pass over a value: what was copied so far, and whether anything was not. */
interface CopyPass {
  readonly toRaw: ToRaw;
  readonly isStoreOwned: IsStoreOwned;
  readonly copies: Map<object, unknown>;
  hasUncopied: boolean;
}

/** Stands for the copy of an object while what is in it is being copied. */
const UNFINISHED = Symbol('unfinished');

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
export function copyHostValue<T>(
  value: T,
  toRaw: ToRaw = asIs,
  isStoreOwned: IsStoreOwned = never,
): T {
  return copy(value, { toRaw, isStoreOwned, copies: new Map(), hasUncopied: false }) as T;
}

function copy(value: unknown, pass: CopyPass): unknown {
  if (typeof value === 'function') pass.hasUncopied = true;
  if (typeof value !== 'object' || value === null) return value;
  const source = pass.toRaw(value);
  if (pass.isStoreOwned(source)) {
    adopted.add(source);
    return source;
  }
  const known = pass.copies.get(source);
  if (known === UNFINISHED) {
    throw new TypeError(
      'osdlabel: an object passed to the annotator holds a reference to itself, which cannot be stored',
    );
  }
  if (known !== undefined) return known;
  pass.copies.set(source, UNFINISHED);
  const result = copyContents(source, pass);
  pass.copies.set(source, result);
  return result;
}

function copyContents(source: object, pass: CopyPass): unknown {
  if (Array.isArray(source)) return source.map((item) => copy(item, pass));
  if (source instanceof Map) {
    return new Map([...source].map(([key, item]) => [copy(key, pass), copy(item, pass)] as const));
  }
  if (source instanceof Set) return new Set([...source].map((item) => copy(item, pass)));
  if (!isPlainObject(source)) {
    pass.hasUncopied = true;
    return source;
  }
  const result = shallowCopy(source);
  for (const key of enumerableKeys(result)) result[key] = copy(result[key], pass);
  return result;
}

/**
 * What a state holds after a host passes `value` for something it replaces
 * whole, such as the contexts: `held` itself if `value` equals it, and otherwise
 * a copy. If it holds something that is not copied, which may have changed in
 * place, it counts as equal only when `held` was copied from this very object.
 * So an effect that sets one stable array settles, whatever is in the array, and
 * a new array holding a changed instance is a change.
 *
 * What a store of the framework owns is not copied, wherever it is in `value`:
 * the state then follows what the host writes into its store. Only for what no
 * action changes in place, which would write into the host's store in turn.
 * Such an object equals itself alone, since an equal one is another to follow.
 *
 * @param held What the state holds, without proxies, if the caller can tell.
 *   Without it the same object gives the same copy again, which a store that
 *   compares by identity takes as no change.
 */
export function updateHostValue<T extends object>(
  held: T | undefined,
  value: T,
  toRaw: ToRaw = asIs,
  isStoreOwned: IsStoreOwned = never,
): T {
  const source = toRaw(value) as T;
  if (held === source) return held;
  const candidate = held ?? (lastCopies.get(source) as T | undefined);
  if (candidate !== undefined) {
    const comparison = compare(candidate, source, toRaw, isStoreOwned);
    if (comparison === 'equal') return candidate;
    if (comparison === 'unknown' && isCopyOf(candidate, source)) return candidate;
  }
  const result = copyHostValue(source, toRaw, isStoreOwned);
  recordSource(result, source);
  lastCopies.set(source, result);
  return result;
}

/** What {@link copyAnnotation} makes of an annotation. */
export interface AnnotationCopy<T> {
  readonly annotation: T;
  /** It is the one the state holds, and nothing says that it changed. */
  readonly isHeld: boolean;
  /** It holds something that was not copied; see {@link Comparison}. */
  readonly hasUncopied: boolean;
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
 *   passes the same data twice changes nothing the second time either.
 * @param isSameSource Whether `held` was copied from the very object the host
 *   passes again: then what looks equal is taken to be, uncopied values too.
 */
export function copyAnnotation<T extends object>(
  value: T,
  toRaw: ToRaw = asIs,
  held?: object | undefined,
  isSameSource = false,
): AnnotationCopy<T> {
  const source = toRaw(value) as T;
  const isKnown = stored.has(source);
  if (isKnown || !isPlainObject(source)) {
    const hasUncopied = !isKnown || storedUncopied.has(source);
    return {
      annotation: source,
      isHeld: source === held && (!hasUncopied || isSameSource),
      hasUncopied,
    };
  }

  const pass: CopyPass = {
    toRaw,
    isStoreOwned: never,
    copies: new Map([[source, UNFINISHED]]),
    hasUncopied: false,
  };
  const result = shallowCopy(source);
  const heldFields = held as Record<PropertyKey, unknown> | undefined;
  const keys = enumerableKeys(result);
  let isEqual =
    heldFields !== undefined &&
    keys.length === enumerableKeys(heldFields).length &&
    keys.every((key) => Object.hasOwn(heldFields, key));
  for (const key of keys) {
    const heldField = heldFields && Object.hasOwn(heldFields, key) ? heldFields[key] : UNFINISHED;
    result[key] = copyField(result[key], heldField, isSameSource, pass);
    if (!Object.is(result[key], heldField)) isEqual = false;
  }
  const { hasUncopied } = pass;
  if (isEqual && (!hasUncopied || isSameSource)) {
    return { annotation: held as T, isHeld: true, hasUncopied };
  }
  return { annotation: markStored(result as T, hasUncopied), isHeld: false, hasUncopied };
}

/** Copies one field of an annotation, or gives back the equal one that is held. */
function copyField(field: unknown, held: unknown, isSameSource: boolean, pass: CopyPass): unknown {
  if (typeof field !== 'object' || field === null) return copy(field, pass);
  const source = pass.toRaw(field);
  if (stored.has(source)) {
    if (storedUncopied.has(source)) pass.hasUncopied = true;
    return source;
  }
  const comparison = compare(held, source, pass.toRaw);
  if (comparison === 'equal') return held;
  if (comparison === 'unknown' && isSameSource) {
    pass.hasUncopied = true;
    return held;
  }
  const copied = copy(source, pass) as object;
  // Not the host's own object, which something else may change.
  return copied === source ? copied : markStored(copied, pass.hasUncopied);
}

/** Records an annotation, or a field of one, a reducer built, so that a host can pass it back. */
export function markStored<T extends object>(value: T, hasUncopied = false): T {
  stored.add(value);
  if (hasUncopied) storedUncopied.add(value);
  return value;
}

/** Whether a stored annotation holds something that was not copied. */
export function isUncopied(annotation: object | undefined): boolean {
  return annotation !== undefined && storedUncopied.has(annotation);
}

/**
 * Compares a copy that is held with what a host passes, by value: primitives by
 * `Object.is`, arrays, `Map`s and `Set`s item by item in order, and plain objects
 * by the keys the copy takes, in any order. Anything else is `different` unless
 * it is the same object, and `unknown` if it is.
 *
 * It stops at the first difference, and goes as deep as `held` at most, so an
 * object of the host's that holds itself is no danger. A pair of objects is
 * compared once, however many ways lead to it.
 */
export function compareHostValue(held: unknown, value: unknown): Comparison {
  return compare(held, value, asIs);
}

function compare(
  held: unknown,
  value: unknown,
  toRaw: ToRaw,
  isStoreOwned: IsStoreOwned = never,
): Comparison {
  /** What each object that is held was found to look like. */
  const compared = new Map<object, object>();
  let hasUncopied = false;

  const looksEqual = (a: unknown, b: unknown): boolean => {
    if (typeof a === 'function' && a === b) hasUncopied = true;
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) {
      return Object.is(a, b);
    }
    const source = toRaw(b);
    if (compared.get(a) === source) return true;
    if (a !== source && (adopted.has(a) || isStoreOwned(source))) return false;
    // Before looking inside: an object a store owns may hold itself. Taken back
    // by no one, since the first difference ends the comparison.
    compared.set(a, source);
    return looksEqualInside(a, source);
  };

  const looksEqualInside = (a: object, b: object): boolean => {
    if (Array.isArray(a)) {
      if (!Array.isArray(b) || a.length !== b.length) return false;
      // By index: `every` passes over the holes of a sparse array.
      for (let i = 0; i < a.length; i++) {
        if (i in a !== i in b || !looksEqual(a[i], b[i])) return false;
      }
      return true;
    }
    if (a instanceof Map) return b instanceof Map && looksEqual([...a], [...b]);
    if (a instanceof Set) return b instanceof Set && looksEqual([...a], [...b]);
    if (!isPlainObject(a)) {
      hasUncopied = true;
      return a === b;
    }
    if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
    const left = a as Record<PropertyKey, unknown>;
    const right = b as Record<PropertyKey, unknown>;
    const keys = enumerableKeys(left);
    return (
      keys.length === enumerableKeys(right).length &&
      keys.every((key) => Object.hasOwn(right, key) && looksEqual(left[key], right[key]))
    );
  };

  if (!looksEqual(held, value)) return 'different';
  return hasUncopied ? 'unknown' : 'equal';
}

function isPlainObject(value: object): boolean {
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** The keys a copy takes: an object's own enumerable ones, symbols included. */
function enumerableKeys(value: object): PropertyKey[] {
  const symbols = Object.getOwnPropertySymbols(value);
  if (symbols.length === 0) return Object.keys(value);
  return [
    ...Object.keys(value),
    ...symbols.filter((symbol) => Object.prototype.propertyIsEnumerable.call(value, symbol)),
  ];
}

/** Its own enumerable properties, `__proto__` as data like any other, and its lack of a prototype. */
function shallowCopy(value: object): Record<PropertyKey, unknown> {
  return Object.getPrototypeOf(value) === null
    ? (Object.assign(Object.create(null), value) as Record<PropertyKey, unknown>)
    : { ...value };
}
