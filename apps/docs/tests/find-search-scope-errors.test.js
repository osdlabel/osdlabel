import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSearchScopeErrors } from '../scripts/lib/find-search-scope-errors.js';

const indexed = '<main data-pagefind-body lang="en"></main>';
const skipped = '<main lang="en"><p>data-pagefind-body</p></main>';
const packages = ['osdlabel', '@osdlabel/react'];
const good = {
  'api/reference/readme/index.html': indexed,
  'api/reference/osdlabel/readme/index.html': indexed,
  'api/reference/osdlabel/functions/serialize/index.html': indexed,
  'api/reference/osdlabel/react/readme/index.html': indexed,
  'api/reference/osdlabel/react/hooks/readme/index.html': skipped,
  'api/reference/osdlabel/react/components/toolbar/readme/index.html': skipped,
};

/** @param {Record<string, string>} overrides */
function check(overrides) {
  return findSearchScopeErrors(new Map(Object.entries({ ...good, ...overrides })), packages);
}

test('accepts searchable overviews and unsearchable sub-path modules', () => {
  assert.deepEqual(check({}), []);
});

test('flags a sub-path module that is in the search', () => {
  const path = 'api/reference/osdlabel/react/hooks/readme/index.html';
  assert.deepEqual(check({ [path]: indexed }), [
    `${path}: a sub-path module page is in the search`,
  ]);
});

test('flags an overview that is not in the search', () => {
  const path = 'api/reference/osdlabel/react/readme/index.html';
  assert.deepEqual(check({ [path]: skipped }), [
    `${path}: a package overview is missing from the search`,
  ]);
});

test('flags a package with no overview', () => {
  assert.deepEqual(findSearchScopeErrors(new Map(), ['osdlabel']), [
    'api/reference/osdlabel/readme/index.html: the package has no overview page',
  ]);
});
