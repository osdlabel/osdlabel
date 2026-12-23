import { defineConfig, mergeConfig } from 'vitest/config';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import base from './vitest.config';

// The same tests against Solid's production build. `conditions` cannot do it
// (Vitest and vite-plugin-solid both add `development`), so alias the files.
const solid = dirname(createRequire(import.meta.url).resolve('solid-js/package.json'));
export default mergeConfig(
  base,
  defineConfig({
    resolve: {
      alias: [
        { find: /^solid-js$/, replacement: resolve(solid, 'dist/solid.js') },
        { find: /^solid-js\/store$/, replacement: resolve(solid, 'store/dist/store.js') },
        { find: /^solid-js\/web$/, replacement: resolve(solid, 'web/dist/web.js') },
      ],
    },
    test: { env: { EXPECT_SOLID_BUILD: 'prod' } },
  }),
);
