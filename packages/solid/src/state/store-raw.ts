import { $PROXY } from 'solid-js';
import { $RAW, unwrap } from 'solid-js/store';
import type { WriteOptions } from 'osdlabel/state-writes';

/**
 * The object behind a store proxy, or the object itself. Not `unwrap`, which
 * writes into a plain object that holds proxies, and that may be the host's.
 */
function toRaw(value: object): object {
  return (value as { readonly [$RAW]?: object })[$RAW] ?? value;
}

/**
 * Whether one of Solid's stores has handed out a proxy for the object: the mark
 * is on the object itself. Contexts kept in a host's store are so recognised,
 * whether the host passes the store's proxy, an array of proxies or `unwrap`'s
 * result, and are held as they are. The two stores then share the signals that
 * are on those objects too, so a write the host makes is seen at once, inside a
 * `batch` as well, and the host's effect need not run again to pass it.
 *
 * React has no counterpart: a host's state there is replaced, not written into.
 */
function isStoreOwned(value: object): boolean {
  return $PROXY in value;
}

/**
 * What the shared writes need to know about one of Solid's stores.
 *
 * @internal
 */
export function writeOptions<TState extends object>(state: TState): WriteOptions<TState> {
  return { base: unwrap(state), toRaw, isStoreOwned };
}
