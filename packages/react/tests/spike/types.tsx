// Checked by `tsc -p tsconfig.tests.json`, never run.
import { useSyncExternalStore } from 'react';
import type { Annotation, AnnotationId } from '@osdlabel/annotation';
import type { ImageId } from '@osdlabel/viewer-api';
import type { OsdFields } from 'osdlabel';
import {
  Annotator,
  createAnnotatorStore,
  type AnnotatorProps,
  type AnnotatorStore,
  type AnnotatorWithStoreProps,
} from '../../src/index.js';

declare const base: Pick<AnnotatorProps, 'images' | 'contexts'>;
declare const seed: NonNullable<AnnotatorProps['initialAnnotations']>;
declare const maybe: AnnotatorStore | undefined;
const store = createAnnotatorStore({ initialAnnotations: seed });

export const ok = [
  <Annotator {...base} />,
  <Annotator {...base} initialAnnotations={seed} getInitialCellTransform={() => undefined} />,
  <Annotator {...base} store={store} />,
  <Annotator {...base} store={store} initialAnnotations={undefined} />,
  // Absent means a private store; if it arrives later it is ignored, with the warning.
  <Annotator {...base} store={maybe} />,
];
const { getSnapshot, subscribe, getConstraintStatus, actions } = store;
// @ts-expect-error opaque: a copy has no brand
export const copy: AnnotatorStore = { getSnapshot, subscribe, getConstraintStatus, actions };
export const refused = [
  // @ts-expect-error the seed belongs to the store
  <Annotator {...base} store={store} initialAnnotations={seed} />,
  // @ts-expect-error so does the initial transform
  <Annotator {...base} store={store} getInitialCellTransform={() => undefined} />,
];

// Wrappers written against today's AnnotatorProps still compile.
export interface HostProps extends AnnotatorProps {
  readonly caseId: string;
}
export const Wrap = ({ caseId: _c, ...rest }: HostProps) => <Annotator {...rest} />;
export const WrapOmit = (props: Omit<AnnotatorProps, 'images'>) => (
  <Annotator {...props} images={[]} />
);

// The same wrappers, had AnnotatorProps itself become the union.
type Union = AnnotatorProps | AnnotatorWithStoreProps;
// @ts-expect-error an interface cannot extend a union
export interface HostProps2 extends Union {
  readonly caseId: string;
}
// @ts-expect-error Omit collapses the union, so neither member matches
export const WrapOmit2 = (props: Omit<Union, 'images'>) => <Annotator {...props} images={[]} />;

// Later additions that break no caller.
interface Change {
  readonly slices: readonly string[];
}
declare const later: { subscribe(listener: (change: Change) => void): () => void; add(): boolean };
export const useLater = () => useSyncExternalStore(later.subscribe, () => 0);
later.subscribe(() => {});
const handler: () => void = later.add;
void handler;
interface StoreLater<E extends object = Record<never, never>> {
  read(): Annotation<OsdFields & E>;
  load(a: Annotation<OsdFields & E>): void;
}
declare const genericLater: StoreLater<{ reviewer: string }>;
declare const plainLater: StoreLater;
export const read: Annotation<OsdFields> = genericLater.read();
void plainLater;

// What deserializeWithExtensions (#269) returns loads today.
declare const extended: Record<
  ImageId,
  Record<AnnotationId, Annotation<OsdFields & { reviewer: string }>>
>;
store.actions.loadAnnotations(extended);
createAnnotatorStore({ initialAnnotations: extended });
