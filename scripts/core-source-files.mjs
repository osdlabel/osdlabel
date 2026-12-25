// The source files `osdlabel/core` reaches, found by following its imports.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@typescript-eslint/parser';

const root = fileURLToPath(new URL('..', import.meta.url));

/** The file a workspace import names, or `undefined` for a third-party package. */
function resolveSource(specifier, importer) {
  let file;
  if (specifier.startsWith('.')) {
    file = resolve(dirname(importer), specifier.replace(/\.js$/, ''));
  } else {
    const workspace = /^(?:@osdlabel\/([^/]+)|(osdlabel))(?:\/(.+))?$/.exec(specifier);
    if (!workspace) return undefined;
    const [, scoped, unscoped, subpath] = workspace;
    file = join(root, 'packages', scoped ?? unscoped, 'src', subpath ?? 'index');
  }
  // `@osdlabel/annotation` leaves the extension out of some imports.
  if (!existsSync(`${file}.ts`)) throw new Error(`${importer}: cannot find '${specifier}'`);
  return `${file}.ts`;
}

/** Whether TypeScript erases the statement, so that it loads nothing. */
const isTypeOnly = (node) => node.importKind === 'type' || node.exportKind === 'type';

/** @returns {string[]} Paths relative to the repository root. */
export function coreSourceFiles() {
  const files = new Set();
  const queue = [join(root, 'packages/osdlabel/src/core.ts')];
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    if (files.has(file)) continue;
    files.add(file);
    const { body } = parse(readFileSync(file, 'utf8'), { sourceType: 'module' });
    for (const node of body) {
      if (!('source' in node) || !node.source || isTypeOnly(node)) continue;
      const source = resolveSource(node.source.value, file);
      if (source !== undefined) queue.push(source);
    }
  }
  return [...files].map((file) => relative(root, file).replaceAll('\\', '/')).sort();
}
