// How hosts wrap the components, compiled by `host-types.test.mjs` against the
// built declarations. Everything here must also compile against a release from
// before `store` existed (#229), so nothing here names it.
import { lazy, splitProps, type Component, type ComponentProps } from 'solid-js';
import {
  Annotator,
  AnnotatorProvider,
  type AnnotatorProps,
  type AnnotatorProviderProps,
} from '@osdlabel/solid';

declare const images: AnnotatorProps['images'];
declare const contexts: AnnotatorProps['contexts'];
declare const seed: NonNullable<AnnotatorProps['initialAnnotations']>;

// From the component itself.
type FromComponent = ComponentProps<typeof Annotator>;
interface Extended extends FromComponent {
  readonly caseId: string;
}
export const ExtendedHost = (props: Extended) => {
  const [, rest] = splitProps(props, ['caseId']);
  return <Annotator {...rest} />;
};
export const WithoutContexts = (props: Omit<FromComponent, 'contexts'>) => (
  <Annotator {...props} contexts={contexts} />
);
interface ExtendedOmit extends Omit<FromComponent, 'contexts' | 'images'> {
  readonly caseId: string;
}
export const ExtendedOmitHost = (props: ExtendedOmit) => (
  <Annotator {...props} images={images} contexts={contexts} />
);
export const SomeRequired = (
  props: Required<Pick<FromComponent, 'onAnnotationsChange'>> &
    Omit<FromComponent, 'onAnnotationsChange'>,
) => <Annotator {...props} />;
type FromParameters = Parameters<typeof Annotator>[0];
export const ByParameters = (props: FromParameters) => <Annotator {...props} />;

type FromProvider = ComponentProps<typeof AnnotatorProvider>;
export const ProviderWithoutChildren = (props: Omit<FromProvider, 'children'>) => (
  <AnnotatorProvider {...props}>{null}</AnnotatorProvider>
);
interface ExtendedProvider extends Omit<FromProvider, 'children'> {
  readonly caseId: string;
}
export const ExtendedProviderHost = (props: ExtendedProvider) => (
  <AnnotatorProvider {...props}>{null}</AnnotatorProvider>
);

// From the exported interfaces.
interface HostProps extends AnnotatorProps {
  readonly caseId: string;
}
export const Host = (props: Omit<HostProps, 'caseId'>) => <Annotator {...props} />;
export const HostOmit = (props: Omit<AnnotatorProps, 'images'>) => (
  <Annotator {...props} images={images} />
);
interface HostProviderProps extends AnnotatorProviderProps {
  readonly caseId: string;
}
export const HostProvider = (props: Omit<HostProviderProps, 'caseId'>) => (
  <AnnotatorProvider {...props} />
);

// The components passed around as values.
function withLabel<P extends object>(Wrapped: Component<P>) {
  return (props: P & { readonly label: string }) => <Wrapped {...props} />;
}
const Labelled = withLabel(Annotator);
const Lazy = lazy(async () => ({ default: Annotator }));
export const asValue: Component<AnnotatorProps> = Annotator;
export const values = [
  <Labelled images={images} contexts={contexts} label="x" />,
  <Lazy images={images} contexts={contexts} />,
];

export const used = [
  <Annotator images={images} contexts={contexts} />,
  <Annotator images={images} contexts={contexts} initialAnnotations={seed} />,
  <WithoutContexts images={images} initialAnnotations={seed} />,
  <SomeRequired images={images} contexts={contexts} onAnnotationsChange={() => {}} />,
  <ProviderWithoutChildren initialAnnotations={seed} />,
];
