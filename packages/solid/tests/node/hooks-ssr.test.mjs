// The provider and the hooks rendered on a server, with no viewer below them.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { assertNoDom, importWithPackages } from '../../../../scripts/dom-free-import.mjs';

const { module: hooks, packages } = await importWithPackages(() => import('@osdlabel/solid/hooks'));
const { AnnotatorProvider, useAnnotator } = await import('@osdlabel/solid/state');
const { createComponent, isServer, renderToString } = await import('solid-js/web');

it('imports the hooks without OpenSeadragon', () => {
  assert.ok(packages.includes('@osdlabel/solid'));
  assert.ok(!packages.includes('openseadragon'));
  assert.ok(!packages.includes('@osdlabel/fabric-osd'));
  assertNoDom();
});

it('renders the provider and its hooks to a string', () => {
  assert.ok(isServer, 'this file needs the server build of solid-js');
  function Summary() {
    const { annotationState } = useAnnotator();
    const { isToolEnabled } = hooks.useConstraints();
    const { isFullscreen, isSupported } = hooks.useFullscreen();
    const images = Object.keys(annotationState.byImage).join();
    return `${images} ${isToolEnabled('rectangle')} ${isFullscreen()} ${isSupported()}`;
  }
  const html = renderToString(() =>
    createComponent(AnnotatorProvider, {
      initialAnnotations: { 'slide-1': {} },
      get children() {
        return createComponent(Summary, {});
      },
    }),
  );
  assert.equal(html, 'slide-1 false false false');
  assertNoDom();
});
