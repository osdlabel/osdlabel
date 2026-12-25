/**
 * A deep copy of a value the host handed to a store: plain objects, arrays,
 * `Map`s and `Set`s, all the way down.
 *
 * Without it the store takes the host's own object for its state. Solid then
 * writes later edits into it, and a second store given the same object shares
 * them; Immer freezes it, so the host's own next write to it throws.
 *
 * Strings are shared, not copied, so a mask's payload (megabytes in one string)
 * costs nothing. Anything else, such as a `Date` or a class instance in a
 * host's own annotation field, is passed on as it is: neither store writes into
 * or freezes those.
 */
export function copyHostValue<T>(value: T): T {
  return copy(value) as T;
}

function copy(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return value;
  if (Array.isArray(value)) return value.map(copy);
  if (value instanceof Map) {
    return new Map([...value].map(([key, item]) => [copy(key), copy(item)] as const));
  }
  if (value instanceof Set) return new Set([...value].map(copy));
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return value;
  const result: Record<string, unknown> = { ...value };
  for (const key of Object.keys(result)) result[key] = copy(result[key]);
  return result;
}
