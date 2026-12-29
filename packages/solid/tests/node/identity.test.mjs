// The sub-paths and the main entry must share one set of modules, or a store
// made through one would not be the one the components of the other read.
//
// Run with `--conditions=browser`: the components call client-only APIs as they
// load, on which solid-js's server build throws.
import { it } from 'node:test';
import { assertSameExports, stubOpenSeadragon } from '../../../../scripts/dom-free-import.mjs';

stubOpenSeadragon();
// The components also delegate their events to the document as they load.
globalThis.window = { document: { addEventListener() {} } };
const state = await import('@osdlabel/solid/state');
const hooks = await import('@osdlabel/solid/hooks');
const core = await import('osdlabel/core');
const main = await import('@osdlabel/solid');

it('exports the same values from every entry', () => {
  for (const entry of [state, hooks, core]) assertSameExports(entry, main);
});
