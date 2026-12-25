// `osdlabel` and `osdlabel/core` must share one set of modules: a host may
// import both, and `instanceof` or a comparison across them has to hold.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { assertSameExports, stubOpenSeadragon } from '../../../../scripts/dom-free-import.mjs';

stubOpenSeadragon();
const core = await import('osdlabel/core');
const main = await import('osdlabel');

it('exports the same values from both entries', () => {
  assertSameExports(core, main);
});

it('throws errors either entry recognises', () => {
  for (const { deserialize } of [core, main]) {
    for (const { SerializationError } of [core, main]) {
      assert.throws(() => deserialize({}), SerializationError);
    }
  }
});
