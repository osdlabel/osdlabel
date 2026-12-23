/* global gc */
// node --expose-gc --import ./hooks.mjs leak.mjs
import { createRoot } from 'solid-js';
import { alternatives } from './alternatives.mjs';
import { fill } from './fixture.mjs';
const N = 10_000;
let warns = 0;
let lastWarn = '';
console.warn = (m) => (warns++, (lastWarn = String(m)));
const settle = async () => {
  for (let i = 0; i < 6; i++) {
    gc();
    await new Promise((r) => setTimeout(r, 5));
  }
};
async function run(label, make, { dispose = false, owner = false } = {}) {
  await settle();
  warns = 0;
  const before = process.memoryUsage().heapUsed;
  const refs = [];
  let keep;
  const loop = () => {
    for (let i = 0; i < N; i++) {
      const s = make();
      fill(s, 5);
      s.constraintStatus?.();
      if (dispose) s.dispose();
      refs.push(new WeakRef(s.constraintStatus ?? s), new WeakRef(s.annotationState));
    }
  };
  if (owner)
    createRoot((d) => {
      keep = d;
      loop();
    });
  else loop();
  await settle();
  const refsBytes = refs.length * 40;
  const alive = refs.filter((r) => r.deref()).length;
  const mb = (process.memoryUsage().heapUsed - before - refsBytes) / 1e6;
  console.log(
    `${process.env.SOLID_BUILD.padEnd(6)} ${label.padEnd(44)} alive ${String(alive).padStart(5)}/${refs.length}  heap ${mb.toFixed(1).padStart(6)} MB  warnings ${warns}`,
  );
  globalThis.__keep = keep;
  keep?.();
  globalThis.__keep = undefined;
}
const A = alternatives;
fill(A.e_keyed(), 5);
for (const owner of [false, true]) {
  const w = owner ? ' [in a live component]' : ' [module scope]';
  await run('a root, never disposed' + w, A.a_root, { owner });
  await run('a root, disposed' + w, A.a_root, { owner, dispose: true });
  await run('a memo without a root' + w, A.a_bareMemo, { owner });
  await run('b state only' + w, A.b_stateOnly, { owner });
  await run('c lazy, no root' + w, A.c_lazyNaive, { owner });
  await run('d derived' + w, A.d_derived, { owner });
  await run('e keyed' + w, A.e_keyed, { owner });
}
if (lastWarn) console.log('last warning:', lastWarn);
