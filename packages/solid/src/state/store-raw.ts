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
 * What the shared writes need to know about one of Solid's stores.
 *
 * @internal
 */
export function writeOptions<TState extends object>(state: TState): WriteOptions<TState> {
  return { base: unwrap(state), toRaw };
}
