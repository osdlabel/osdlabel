// Type tests: checked by `tsc -p tsconfig.tests.json` (`pnpm typecheck`), never run.
// Mirrored in the other binding.
import { useSyncExternalStore } from 'react';
import type { Annotation, AnnotationId } from '@osdlabel/annotation';
import type { ImageId } from '@osdlabel/viewer-api';
import type { OsdFields } from 'osdlabel';
import {
  Annotator,
  AnnotatorProvider,
  createAnnotatorStore,
  type AnnotatorProps,
  type AnnotatorProviderProps,
  type AnnotatorProviderWithStoreProps,
  type AnnotatorStore,
  type AnnotatorWithStoreProps,
} from '../../../src/index.js';

declare const base: Pick<AnnotatorProps, 'images' | 'contexts'>;
declare const seed: NonNullable<AnnotatorProps['initialAnnotations']>;
declare const maybe: AnnotatorStore | undefined;
const store = createAnnotatorStore({ initialAnnotations: seed });
createAnnotatorStore();
// Explicitly undefined is allowed, under `exactOptionalPropertyTypes` too.
createAnnotatorStore({ initialAnnotations: undefined, getInitialCellTransform: undefined });

export const accepted = [
  <Annotator {...base} />,
  <Annotator {...base} initialAnnotations={seed} getInitialCellTransform={() => undefined} />,
  <Annotator {...base} store={store} />,
  <Annotator {...base} store={store} initialAnnotations={undefined} />,
  // Refused by `AnnotatorWithStoreProps` below, not by the component, whose props
  // stay one object type that hosts can `Omit` from; it warns when it is run.
  <Annotator {...base} store={store} initialAnnotations={seed} />,
  // Absent, the annotator keeps its state to itself; arriving later, it is ignored.
  <Annotator {...base} store={maybe} />,
  <AnnotatorProvider store={store}>{null}</AnnotatorProvider>,
  <AnnotatorProvider initialAnnotations={seed}>{null}</AnnotatorProvider>,
];

const Strict = (props: AnnotatorWithStoreProps) => <Annotator {...props} />;
const StrictProvider = (props: AnnotatorProviderWithStoreProps) => <AnnotatorProvider {...props} />;
export const refused = [
  // @ts-expect-error the annotations belong to the store
  <Strict {...base} store={store} initialAnnotations={seed} />,
  // @ts-expect-error so does the initial transform
  <Strict {...base} store={store} getInitialCellTransform={() => undefined} />,
  // @ts-expect-error the same for the provider
  <StrictProvider store={store} initialAnnotations={seed} children={null} />,
];

// The brand: a store cannot be made by hand, not even from a real one's parts.
const { getSnapshot, subscribe, getConstraintStatus, actions } = store;
// @ts-expect-error no brand
export const copy: AnnotatorStore = { getSnapshot, subscribe, getConstraintStatus, actions };

// Host wrappers written against the props without a store still compile. They are
// why a second interface has the `store`, rather than `AnnotatorProps` a union.
export interface HostProps extends AnnotatorProps {
  readonly caseId: string;
}
export const Wrap = ({ caseId: _caseId, ...rest }: HostProps) => <Annotator {...rest} />;
export const WrapOmit = (props: Omit<AnnotatorProps, 'images'>) => (
  <Annotator {...props} images={[]} />
);
// A host's own `store` is no conflict: the interface says nothing of one.
export interface HostWithReduxProps extends AnnotatorProps {
  readonly store: { dispatch(action: unknown): void };
}
export interface HostProviderProps extends AnnotatorProviderProps {
  readonly caseId: string;
}
// And wrappers around the new props.
export interface StoreHostProps extends AnnotatorWithStoreProps {
  readonly caseId: string;
}
export interface StoreHostProviderProps extends AnnotatorProviderWithStoreProps {
  readonly caseId: string;
}
export const WrapStore = (props: Omit<AnnotatorWithStoreProps, 'images'>) => (
  <Annotator {...props} images={[]} />
);

// Later additions that would break no host written today: a description of the
// change for a listener, a result from an action, a type for extra fields.
interface Change {
  readonly slices: readonly string[];
}
declare const later: {
  subscribe(listener: (change: Change) => void): () => void;
  addAnnotation(): boolean;
};
later.subscribe(() => {});
export const useLater = () => useSyncExternalStore(later.subscribe, () => 0);
export const handler: () => void = later.addAnnotation;
interface StoreLater<E extends object = Record<never, never>> {
  read(): Annotation<OsdFields & E>;
  load(annotation: Annotation<OsdFields & E>): void;
}
declare const typedLater: StoreLater<{ reviewer: string }>;
declare const plainLater: StoreLater;
export const read: Annotation<OsdFields> = typedLater.read();
plainLater.load(typedLater.read());

// Annotations with a host's extra fields load into a store as they are.
declare const extended: Record<
  ImageId,
  Record<AnnotationId, Annotation<OsdFields & { reviewer: string }>>
>;
store.actions.loadAnnotations(extended);
createAnnotatorStore({ initialAnnotations: extended });
