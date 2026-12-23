/* global performance */
import { createComputed, createRoot, getOwner } from 'solid-js';
import { alternatives as A } from './alternatives.mjs';
import { ann, fill } from './fixture.mjs';
const med = (f, n = 41) => {
  const t = [];
  for (let i = 0; i < n; i++) {
    const a = performance.now();
    f(i);
    t.push(performance.now() - a);
  }
  return t.sort((x, y) => x - y)[n >> 1];
};
const us = (ms) => `${(ms * 1000).toFixed(ms < 0.001 ? 3 : 1)} us`;
for (const N of [300, 3000])
  for (const k of ['a_root', 'd_derived', 'e_keyed']) {
    const s = A[k]();
    fill(s, N);
    s.constraintStatus();
    const read =
      med(() => {
        for (let i = 0; i < 100; i++) s.constraintStatus();
      }) / 100;
    let id = 1e6;
    const write = med(() => s.actions.addAnnotation(ann(id++, 'i0')));
    const readers = 10;
    let sources = 0;
    createRoot(() => {
      for (let i = 0; i < readers; i++)
        createComputed(() => {
          s.constraintStatus();
          sources = getOwner().sources.length;
        });
    });
    const writeR = med(() => s.actions.addAnnotation(ann(id++, 'i0')));
    console.log(
      `${process.env.SOLID_BUILD} N=${N} ${k.padEnd(10)} read ${us(read).padStart(10)} | write, no reader ${us(write).padStart(9)} | write, ${readers} readers ${us(writeR).padStart(10)} | signals each reader subscribes to ${sources}`,
    );
  }
