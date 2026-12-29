// The `store` prop on the forms of `host-types.tsx`, compiled by
// `host-types.test.mjs` against the built declarations.
import type { ComponentProps } from 'solid-js';
import {
  Annotator,
  AnnotatorProvider,
  createAnnotatorStore,
  type AnnotatorProps,
  type AnnotatorStore,
  type AnnotatorWithStoreProps,
} from '@osdlabel/solid';

declare const base: Pick<AnnotatorProps, 'images' | 'contexts'>;
declare const seed: NonNullable<AnnotatorProps['initialAnnotations']>;
declare const maybe: AnnotatorStore | undefined;
const store = createAnnotatorStore({ initialAnnotations: seed });

const WithoutContexts = (props: Omit<ComponentProps<typeof Annotator>, 'contexts'>) => (
  <Annotator {...props} contexts={base.contexts} />
);
const ProviderWithoutChildren = (
  props: Omit<ComponentProps<typeof AnnotatorProvider>, 'children'>,
) => <AnnotatorProvider {...props}>{null}</AnnotatorProvider>;
/** Stricter than the component: refuses the store's own options beside it. */
const Strict = (props: AnnotatorWithStoreProps) => <Annotator {...props} />;

export const accepted = [
  <Annotator {...base} store={store} />,
  <Annotator {...base} store={undefined} />,
  <Annotator {...base} store={maybe} />,
  <WithoutContexts images={base.images} store={store} />,
  <ProviderWithoutChildren store={store} />,
  <Strict {...base} store={store} />,
  // Not refused here: the annotator warns, and the store wins.
  <Annotator {...base} store={store} initialAnnotations={seed} />,
];
export const refused = [
  // @ts-expect-error the annotations belong to the store
  <Strict {...base} store={store} initialAnnotations={seed} />,
  // @ts-expect-error not a store
  <Annotator {...base} store={{ dispatch() {} }} />,
];
