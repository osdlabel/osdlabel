// The ways hosts wrap the components must keep compiling against what ships.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { checkHostTypes } from '../../../../scripts/check-host-types.mjs';

const files = ['host-types.tsx', 'host-store-types.tsx'].map((name) =>
  fileURLToPath(new URL(`host-types/${name}`, import.meta.url)),
);
const jsx = { jsx: ts.JsxEmit.Preserve, jsxImportSource: 'solid-js' };

for (const resolution of ['bundler', 'node16']) {
  for (const exactOptionalPropertyTypes of [true, false]) {
    it(`compiles under ${resolution}, exactOptionalPropertyTypes ${exactOptionalPropertyTypes}`, () => {
      assert.deepEqual(
        checkHostTypes(ts, files, { resolution, exactOptionalPropertyTypes, jsx }),
        [],
      );
    });
  }
}
