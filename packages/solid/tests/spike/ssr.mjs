/* global gc */
// The provider and the store under solid-js's server build, one store per request.
import { createComponent, renderToString } from 'solid-js/web';
import { AnnotatorProvider, createAnnotatorStore, useAnnotator } from '../../dist/state/index.js';
import { fill } from './fixture.mjs';
// useKeyboard's cleanup reads `window`, which today crashes any server render after the fact.
globalThis.window = { removeEventListener() {} };
let warns = 0;
console.warn = () => warns++;
console.error = () => warns++;
const refs = [];
const Count = (p) => {
  const v = useAnnotator();
  return [
    String(v.constraintStatus().rectangle.currentCount),
    '/',
    String(p.store.constraintStatus().rectangle.currentCount),
  ];
};
const request = (n) => {
  const store = createAnnotatorStore();
  fill(store, n);
  refs.push(new WeakRef(store));
  return renderToString(() =>
    createComponent(AnnotatorProvider, {
      store,
      get children() {
        return createComponent(Count, { store });
      },
    }),
  );
};
console.log('html', request(12), request(24));
for (let i = 0; i < 5000; i++) request(6);
for (let i = 0; i < 6; i++) {
  gc();
  await new Promise((r) => setTimeout(r, 5));
}
console.log(
  'requests',
  refs.length,
  'stores alive',
  refs.filter((r) => r.deref()).length,
  'warnings',
  warns,
);
