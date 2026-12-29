// How hosts wrap the components, compiled by `host-types.test.mjs` against the
// built declarations. Everything here must also compile against a release from
// before `store` existed (#229), so nothing here names it.
import { lazy, memo, type ComponentProps, type ComponentType } from 'react';
import {
  Annotator,
  AnnotatorProvider,
  type AnnotatorProps,
  type AnnotatorProviderProps,
} from '@osdlabel/react';

declare const images: AnnotatorProps['images'];
declare const contexts: AnnotatorProps['contexts'];
declare const seed: NonNullable<AnnotatorProps['initialAnnotations']>;

// From the component itself.
type FromComponent = ComponentProps<typeof Annotator>;
interface Extended extends FromComponent {
  readonly caseId: string;
}
export const ExtendedHost = ({ caseId: _caseId, ...rest }: Extended) => <Annotator {...rest} />;
export const WithoutContexts = (props: Omit<FromComponent, 'contexts'>) => (
  <Annotator {...props} contexts={contexts} />
);
interface ExtendedOmit extends Omit<FromComponent, 'contexts' | 'images'> {
  readonly caseId: string;
}
export const ExtendedOmitHost = ({ caseId: _caseId, ...rest }: ExtendedOmit) => (
  <Annotator {...rest} images={images} contexts={contexts} />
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
export const ExtendedProviderHost = ({ caseId: _caseId, ...rest }: ExtendedProvider) => (
  <AnnotatorProvider {...rest}>{null}</AnnotatorProvider>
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
function withLabel<P extends object>(Wrapped: ComponentType<P>) {
  return (props: P & { readonly label: string }) => <Wrapped {...props} />;
}
const Labelled = withLabel(Annotator);
const Memoized = memo(Annotator);
const Lazy = lazy(async () => ({ default: Annotator }));
export const asValue: ComponentType<AnnotatorProps> = Annotator;
export const values = [
  <Labelled key="labelled" images={images} contexts={contexts} label="x" />,
  <Memoized key="memo" images={images} contexts={contexts} initialAnnotations={seed} />,
  <Lazy key="lazy" images={images} contexts={contexts} />,
];

export const used = [
  <Annotator images={images} contexts={contexts} />,
  <Annotator images={images} contexts={contexts} initialAnnotations={seed} />,
  <WithoutContexts images={images} initialAnnotations={seed} />,
  <SomeRequired images={images} contexts={contexts} onAnnotationsChange={() => {}} />,
  <ProviderWithoutChildren initialAnnotations={seed} />,
];
