// The provider and the hooks rendered on a server, with no viewer below them.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { assertNoDom, importWithPackages } from '../../../../scripts/dom-free-import.mjs';

const { module: hooks, packages } = await importWithPackages(() => import('@osdlabel/react/hooks'));
const { AnnotatorProvider, useAnnotator } = await import('@osdlabel/react/state');
const { createElement } = await import('react');
const { renderToString } = await import('react-dom/server');

it('imports the hooks without OpenSeadragon', () => {
  assert.ok(packages.includes('@osdlabel/react'));
  assert.ok(!packages.includes('openseadragon'));
  assert.ok(!packages.includes('@osdlabel/fabric-osd'));
  assertNoDom();
});

it('renders the provider and its hooks to a string', () => {
  function Summary() {
    const { annotationState } = useAnnotator();
    const { isToolEnabled } = hooks.useConstraints();
    const { isFullscreen, isSupported } = hooks.useFullscreen();
    const images = Object.keys(annotationState.byImage).join();
    return `${images} ${isToolEnabled('rectangle')} ${isFullscreen} ${isSupported}`;
  }
  const html = renderToString(
    createElement(
      AnnotatorProvider,
      { initialAnnotations: { 'slide-1': {} } },
      createElement(Summary),
    ),
  );
  assert.equal(html, 'slide-1 false false false');
  assertNoDom();
});
