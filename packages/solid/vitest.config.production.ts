import { defineConfig } from 'vitest/config';
import solidPlugin from 'vite-plugin-solid';
import { fileURLToPath } from 'node:url';

const solid = (path: string) =>
  fileURLToPath(new URL(`./node_modules/solid-js/${path}`, import.meta.url));

/**
 * The teardown tests again, against Solid's production build. Its components
 * have no owner of their own, so an unmount cleans up in another order than in
 * the development build the main config resolves (#239). The test file checks
 * that this config got the build it asks for.
 */
export default defineConfig({
  plugins: [solidPlugin({ dev: false })],
  resolve: {
    // By file: vitest resolves the `development` condition whatever is asked.
    alias: [
      { find: /^solid-js$/, replacement: solid('dist/solid.js') },
      { find: /^solid-js\/web$/, replacement: solid('web/dist/web.js') },
      { find: /^solid-js\/store$/, replacement: solid('store/dist/store.js') },
    ],
  },
  test: {
    server: { deps: { inline: [/solid-js/] } },
    env: { VITE_SOLID_BUILD: 'production' },
    environment: 'jsdom',
    globals: true,
    include: [
      'tests/unit/hooks/useAnnotationTool.interrupted-stroke.test.ts',
      // Rests on the mark a store leaves on an object, which each build makes.
      'tests/unit/components/annotator-contexts.test.ts',
      // Rests on the order the cells' effects and cleanups run in.
      'tests/unit/components/grid-selection.test.ts',
      'tests/unit/components/selection-follows-state.test.ts',
      // Solid's store refuses some ids by itself, in either build.
      'tests/unit/state/host-objects.test.ts',
      // Rests on the provider's effects running after its children's.
      'tests/unit/state/host-callbacks.test.ts',
      // Rests on what an unmount cleans up first, and on roots without owners.
      'tests/unit/state/annotator-store.test.ts',
      'tests/unit/components/annotator-remount.test.ts',
      'tests/unit/components/annotator-private-store.test.ts',
    ],
    setupFiles: ['./tests/setup.ts'],
  },
});
