// TypeDoc options for the API reference, shared by the starlight-typedoc
// plugin (astro.config.mjs) and the strict check that runs before the site
// build (`pnpm check:typedoc`), so the two cannot drift apart. Core TypeDoc
// options only: the check does not load typedoc-plugin-markdown, so a markdown
// plugin option here would fail it as unknown; set those in astro.config.mjs.
//
// In `packages` mode each package is converted with its own options: the root
// ones are not passed down, so anything that should shape a package's
// reflections goes in `packageOptions`.
//
// Symbols a public type references but that are deliberately not exported are
// listed per package, in `intentionallyNotExported` in that package's
// `typedoc.json`: in `packages` mode each package is converted, and checked,
// with its own options, and a shared list is reported unused wherever a
// symbol does not occur.
//
// Each symbol is documented once, in the package that declares it:
// scripts/typedoc-plugin-reexports.mjs turns a re-export from another package
// into a reference to the declaring package's reflection, instead of a copy.

import { fileURLToPath } from 'node:url';

/** @type {import('typedoc').TypeDocOptions} */
export default {
  entryPoints: [
    '../../packages/annotation',
    '../../packages/viewer-api',
    '../../packages/geometry',
    '../../packages/mask',
    '../../packages/annotation-context',
    '../../packages/validation',
    '../../packages/fabric-annotations',
    '../../packages/fabric-osd',
    '../../packages/osd-helper',
    '../../packages/decoration',
    '../../packages/osdlabel',
    '../../packages/solid',
    '../../packages/react',
  ],
  entryPointStrategy: 'packages',
  tsconfig: '../../packages/annotation/tsconfig.json',
  // The reference's index page. It must be a real file: with `none`,
  // starlight-typedoc deletes every package's overview page (#237).
  readme: './src/api-reference-intro.md',
  plugin: [fileURLToPath(new URL('./scripts/typedoc-plugin-reexports.mjs', import.meta.url))],
  packageOptions: {
    excludePrivate: true,
    excludeInternal: true,
  },
};
