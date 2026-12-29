// The sub-paths and the main entry must share one set of modules, or a store
// made through one would not be the one the components of the other read.
import { it } from 'node:test';
import { assertSameExports, stubOpenSeadragon } from '../../../../scripts/dom-free-import.mjs';

stubOpenSeadragon();
const state = await import('@osdlabel/react/state');
const hooks = await import('@osdlabel/react/hooks');
const core = await import('osdlabel/core');
const main = await import('@osdlabel/react');

it('exports the same values from every entry', () => {
  for (const entry of [state, hooks, core]) assertSameExports(entry, main);
});
