// Helpers for the `tests/node` suites, which check that an entry point's built
// output can be imported and used in plain Node, with no DOM.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

/** The package a resolved module URL belongs to, or `undefined` for a Node built-in. */
function packageOf(url) {
  if (!url.startsWith('file:')) return undefined;
  const path = decodeURIComponent(new URL(url).pathname);
  // A workspace package resolves to its real path, `packages/<name>/dist/…`.
  // Checked last: the repository may itself sit under a `node_modules`.
  const installed = /.*\/node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(path);
  const workspace = /.*\/packages\/([^/]+)\/dist\//.exec(path);
  if (workspace && (!installed || workspace[0].length > installed[0].length)) {
    return workspace[1] === 'osdlabel' ? 'osdlabel' : `@osdlabel/${workspace[1]}`;
  }
  return installed?.[1];
}

/**
 * Imports a module and reports every package that import loaded, however
 * indirectly. Call it once per process, before anything else is imported: a
 * module already loaded is not reported again.
 *
 * @param {() => Promise<Record<string, unknown>>} load e.g. `() => import('osdlabel/core')`
 */
export async function importWithPackages(load) {
  assertNoDom();
  const packages = new Set();
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      const resolved = nextResolve(specifier, context);
      const name = packageOf(resolved.url);
      if (name !== undefined) packages.add(name);
      return resolved;
    },
  });
  try {
    const module = await load();
    assertNoDom();
    return { module, packages: [...packages].sort() };
  } finally {
    hooks.deregister();
  }
}

/** Fails if something defined a DOM, which would make these suites pass for the wrong reason. */
export function assertNoDom() {
  for (const name of ['window', 'document', 'HTMLElement', 'HTMLCanvasElement']) {
    assert.equal(typeof globalThis[name], 'undefined', `${name} must not exist here`);
  }
}

/**
 * Makes `openseadragon` resolve to an empty module from here on, so a package's
 * main entry, which cannot load in Node, can be compared with its DOM-free one.
 */
export function stubOpenSeadragon() {
  registerHooks({
    resolve: (specifier, context, nextResolve) =>
      specifier === 'openseadragon'
        ? { url: 'data:text/javascript,export default {}', shortCircuit: true }
        : nextResolve(specifier, context),
  });
}

/** Asserts that every export of `entry` is the very same value in `main`. */
export function assertSameExports(entry, main) {
  const names = Object.keys(entry);
  assert.ok(names.length > 0);
  for (const name of names) {
    assert.ok(name in main, `${name} is missing from the main entry`);
    assert.equal(entry[name], main[name], `${name} is a different value in the main entry`);
  }
}

/** How many of the `WeakRef`s still hold their object once it has been garbage collected. */
export async function aliveAfterGc(refs) {
  // As `node --expose-gc` would, for the suites are run without it.
  setFlagsFromString('--expose-gc');
  const gc = runInNewContext('gc');
  for (let i = 0; i < 4; i++) {
    // A turn of the loop first: a WeakRef holds its object until the task that read it ends.
    await new Promise((resolve) => setTimeout(resolve, 1));
    gc();
  }
  return refs.filter((ref) => ref.deref() !== undefined).length;
}
