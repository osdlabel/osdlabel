// Type-checks files written as a host would write them, importing a binding by
// its name and so its built declarations, as TypeScript resolves it from inside
// the package.

/**
 * @param {import('typescript')} ts The package's own TypeScript.
 * @param {string[]} files The host's files; the package's `dist` must be built.
 * @param {object} options
 * @param {'bundler' | 'node16'} options.resolution
 * @param {boolean} options.exactOptionalPropertyTypes
 * @param {import('typescript').CompilerOptions} options.jsx
 * @returns {string[]} The errors.
 */
export function checkHostTypes(ts, files, { resolution, exactOptionalPropertyTypes, jsx }) {
  const node16 = resolution === 'node16';
  const program = ts.createProgram(files, {
    module: node16 ? ts.ModuleKind.Node16 : ts.ModuleKind.ESNext,
    moduleResolution: node16 ? ts.ModuleResolutionKind.Node16 : ts.ModuleResolutionKind.Bundler,
    target: ts.ScriptTarget.ES2022,
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    types: [],
    exactOptionalPropertyTypes,
    ...jsx,
  });
  return ts.getPreEmitDiagnostics(program).map(({ file, start, messageText }) => {
    const at = file ? `${file.fileName}:${file.getLineAndCharacterOfPosition(start).line + 1}` : '';
    return `${at}: ${ts.flattenDiagnosticMessageText(messageText, '\n')}`;
  });
}
