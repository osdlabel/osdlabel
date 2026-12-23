// Resolves solid-js to one named build and stubs OpenSeadragon, which touches
// `document` at import. SOLID_BUILD = dev | prod | server.
import { registerHooks } from 'node:module';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const root = path.dirname(createRequire(import.meta.url).resolve('solid-js/package.json'));
const b = process.env.SOLID_BUILD ?? 'prod';
const file = {
  dev: ['dist/dev.js', 'store/dist/dev.js', 'web/dist/dev.js'],
  prod: ['dist/solid.js', 'store/dist/store.js', 'web/dist/web.js'],
  server: ['dist/server.js', 'store/dist/server.js', 'web/dist/server.js'],
}[b];
const map = { 'solid-js': file[0], 'solid-js/store': file[1], 'solid-js/web': file[2] };
registerHooks({
  resolve(spec, ctx, next) {
    if (map[spec])
      return { url: pathToFileURL(path.join(root, map[spec])).href, shortCircuit: true };
    if (spec === 'openseadragon')
      return { url: 'data:text/javascript,export default {}', shortCircuit: true };
    return next(spec, ctx);
  },
});
