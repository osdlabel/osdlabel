// Compiles a host's imports the way `moduleResolution: node` (node10) does,
// with `skipLibCheck` off. That mode ignores a package's `exports`, so a
// sub-path another package's declarations import resolves only if
// `typesVersions` maps it; a miss is an error in the host's own build.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * @param {import('typescript')} ts The package's own TypeScript.
 * @param {string} packageDir The binding's directory; its `dist` must be built.
 * @returns {string[]} The errors, those in third-party declarations left out.
 */
export function checkNode10Types(ts, packageDir) {
  const dist = join(packageDir, 'dist');
  const hostFile = join(packageDir, 'node10-host.ts'); // Never written to disk.
  const hostSource = `
    import {
      Annotator, createAnnotatorStore, DEFAULT_KEYBOARD_SHORTCUTS,
      type AnnotatorProps, type AnnotatorStore, type AnnotatorWithStoreProps,
    } from './dist/index.js';
    import { createAnnotatorStore as fromState } from './dist/state/index.js';
    import { SerializationError } from 'osdlabel';
    import { SerializationError as CoreError, type OsdAnnotation } from 'osdlabel/core';
    export const key: string = DEFAULT_KEYBOARD_SHORTCUTS.circleTool;
    export const error: SerializationError = new CoreError('');
    // Fails if the types silently became \`any\`.
    // @ts-expect-error
    export const notANumber: number = {} as OsdAnnotation['rawAnnotationData']['format'];
    export { Annotator };
    export const store: AnnotatorStore = createAnnotatorStore();
    export const same: AnnotatorStore = fromState();
    export interface HostProps extends AnnotatorProps { readonly caseId: string }
    export interface StoreHostProps extends AnnotatorWithStoreProps { readonly caseId: string }
    declare const props: Pick<AnnotatorProps, 'images' | 'contexts'>;
    Annotator({ ...props });
    Annotator({ ...props, store });
    // @ts-expect-error The annotations belong to the store.
    Annotator({ ...props, store, initialAnnotations: {} });
  `;
  const options = {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Node10,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.Preserve,
    esModuleInterop: true,
    noEmit: true,
    skipLibCheck: false,
    strict: true,
    types: [],
  };
  const host = ts.createCompilerHost(options);
  const { fileExists, getSourceFile, readFile } = host;
  host.fileExists = (file) => file === hostFile || fileExists(file);
  host.readFile = (file) => (file === hostFile ? hostSource : readFile(file));
  host.getSourceFile = (file, ...rest) =>
    file === hostFile
      ? ts.createSourceFile(file, hostSource, options.target)
      : getSourceFile(file, ...rest);

  // Every declaration file, not only those the main entry reaches.
  const declarations = readdirSync(dist, { recursive: true })
    .filter((file) => file.endsWith('.d.ts'))
    .map((file) => join(dist, file));
  return ts
    .getPreEmitDiagnostics(ts.createProgram([hostFile, ...declarations], options, host))
    .filter(({ file }) => !file?.fileName.includes('/node_modules/'))
    .map(
      ({ file, messageText }) =>
        `${file?.fileName ?? ''}: ${ts.flattenDiagnosticMessageText(messageText, '\n')}`,
    );
}
