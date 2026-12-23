/**
 * Post-build guard: fail the docs build if the site search indexes the API
 * reference's sub-path module pages, or leaves out a package overview. The pages
 * are marked by `typedoc-plugin-overviews.mjs`; the rule lives in
 * `lib/find-search-scope-errors.js`, and this file is only the CLI.
 *
 * Usage: node scripts/check-search-scope.js [distDir]   (default: ./dist)
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import typeDocOptions from '../typedoc.config.mjs';
import { findSearchScopeErrors } from './lib/find-search-scope-errors.js';

const docsDir = fileURLToPath(new URL('..', import.meta.url));
const distDir = resolve(process.argv[2] ?? join(docsDir, 'dist'));
const pages = new Map(
  readdirSync(distDir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
    .map((entry) => join(entry.parentPath, entry.name))
    .map((file) => [relative(distDir, file).split(sep).join('/'), readFileSync(file, 'utf8')]),
);
const packageNames = (typeDocOptions.entryPoints ?? []).map(
  (dir) => JSON.parse(readFileSync(join(docsDir, dir, 'package.json'), 'utf8')).name,
);

const errors = findSearchScopeErrors(pages, packageNames);
if (packageNames.length === 0) errors.push('typedoc.config.mjs lists no packages');
if (errors.length > 0) {
  console.error(`check-search-scope: ${errors.length} error(s):\n  ${errors.join('\n  ')}`);
  process.exit(1);
}
console.log(`check-search-scope: ${packageNames.length} package overviews OK`);
