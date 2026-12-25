import { $RAW, unwrap } from 'solid-js/store';
import type { AnnotationState } from '@osdlabel/viewer-api';
import type { OsdFields } from 'osdlabel';
import type { AnnotationWriteOptions } from 'osdlabel/annotation-writes';

/**
 * The object behind a store proxy, or the object itself. Not `unwrap`, which
 * writes into a plain object that holds proxies, and that may be the host's.
 */
function toRaw(value: object): object {
  return (value as { readonly [$RAW]?: object })[$RAW] ?? value;
}

/**
 * What the shared annotation reducer needs to know about Solid's store.
 *
 * @internal
 */
export function annotationOptions(state: AnnotationState<OsdFields>): AnnotationWriteOptions {
  return { base: unwrap(state), toRaw };
}
