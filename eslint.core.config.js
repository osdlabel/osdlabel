// Keeps the DOM out of `osdlabel/core`, at call time as well as at import. The
// `tests/node` suites import it in plain Node, but a function that reads
// `document` only when called would pass them unless a test happened to call it.
//
// Run by `pnpm lint:root`, over the files `core.ts` reaches whichever package
// they are in, so moving or adding a module needs no change here. It is not part
// of `eslint.config.js`: a package's lint is cached on its own files, and would
// miss that another package's change had made one of them reachable from `core`.
import tsParser from '@typescript-eslint/parser';
import tsPlugin from '@typescript-eslint/eslint-plugin';
import { coreSourceFiles } from './scripts/core-source-files.mjs';

export default [
  { ignores: ['**/dist/**', '**/node_modules/**', '**/*.js', '**/*.mjs', '**/*.cjs'] },
  {
    files: coreSourceFiles(),
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaVersion: 'latest', sourceType: 'module', lib: ['esnext'] },
      // The only globals allowed beyond the language's own: a list of what is
      // fine, not of what is not, so nothing the DOM has can be forgotten.
      globals: {
        console: 'readonly',
        // In every browser and in Node. `generateId` still checks for it: a
        // browser has no `randomUUID` on a page served over plain HTTP.
        crypto: 'readonly',
        atob: 'readonly',
        btoa: 'readonly',
        // As a type, in `shouldSkipKeyboardShortcut`'s signature.
        EventTarget: 'readonly',
      },
    },
    // Not enabled here, only known, for the disable comments that name its rules.
    plugins: { '@typescript-eslint': tsPlugin },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      'no-undef': ['error', { typeof: true }],
      // The way round the rule above: `globalThis.document`.
      'no-restricted-globals': ['error', 'globalThis'],
    },
  },
];
