// The declarations must keep compiling for a host on `moduleResolution: node`.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { checkNode10Types } from '../../../../scripts/check-node10-types.mjs';

it('type-checks under node10 module resolution', () => {
  const packageDir = fileURLToPath(new URL('../..', import.meta.url));
  assert.deepEqual(checkNode10Types(ts, packageDir), []);
});
