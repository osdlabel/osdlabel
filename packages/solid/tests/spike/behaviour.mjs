// What each alternative answers after a write, and when it is stale.
import { createComputed, createRoot } from 'solid-js';
import { alternatives as A } from './alternatives.mjs';
import { ann, fill } from './fixture.mjs';
console.warn = () => {};
const count = (s) => s.constraintStatus().rectangle.currentCount;
const add = (s, i) => s.actions.addAnnotation(ann(i * 6, 'i0'));
for (const k of ['a_root', 'c_lazyNaive', 'c_lazyRoot', 'd_derived', 'e_keyed']) {
  const row = {};
  {
    const s = A[k]();
    fill(s, 0);
    s.constraintStatus();
    add(s, 1);
    add(s, 2);
    row['after 2 adds'] = count(s);
  }
  {
    const s = A[k]();
    fill(s, 0);
    s.constraintStatus();
    add(s, 1);
    s.dispose?.();
    add(s, 2);
    row['2 adds, disposed between'] = count(s);
  }
  {
    // first read happens in a component that then goes away
    const s = A[k]();
    fill(s, 0);
    createRoot((d) => {
      s.constraintStatus();
      d();
    });
    add(s, 1);
    add(s, 2);
    row['first reader unmounted'] = count(s);
  }
  {
    // created in a component that then goes away; the store lives on
    let s;
    createRoot((d) => {
      s = A[k]();
      fill(s, 0);
      s.constraintStatus();
      d();
    });
    add(s, 1);
    add(s, 2);
    row['creator unmounted'] = count(s);
  }
  {
    let runs = 0;
    const s = A[k]();
    fill(s, 0);
    createRoot(() =>
      createComputed(() => {
        s.constraintStatus();
        runs++;
      }),
    );
    runs = 0;
    add(s, 1);
    const onAdd = runs;
    s.actions.setBrushRadius(40);
    const onUnrelated = runs - onAdd;
    row['outside reader reruns: add / unrelated UI'] = `${onAdd} / ${onUnrelated}`;
  }
  console.log(process.env.SOLID_BUILD, k, JSON.stringify(row));
}
