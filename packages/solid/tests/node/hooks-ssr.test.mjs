// The provider and the hooks rendered on a server, with no viewer below them.
import { it } from 'node:test';
import assert from 'node:assert/strict';
import {
  aliveAfterGc,
  assertNoDom,
  importWithPackages,
} from '../../../../scripts/dom-free-import.mjs';

const { module: hooks, packages } = await importWithPackages(() => import('@osdlabel/solid/hooks'));
const { AnnotatorProvider, createAnnotatorStore, useAnnotator } =
  await import('@osdlabel/solid/state');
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

it('renders a store per request, warning about nothing and keeping no old one alive', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const error = t.mock.method(console, 'error', () => {});
  const refs = [];
  const request = (imageId) => {
    const store = createAnnotatorStore({ initialAnnotations: { [imageId]: {} } });
    refs.push(new WeakRef(store));
    const Count = () => {
      const { annotationState, actions } = useAnnotator();
      assert.equal(actions, store.actions);
      return Object.keys(annotationState.byImage).join();
    };
    return renderToString(() =>
      createComponent(AnnotatorProvider, {
        store,
        get children() {
          return createComponent(Count, {});
        },
      }),
    );
  };
  assert.equal(request('slide-1'), 'slide-1');
  assert.equal(request('slide-2'), 'slide-2');
  for (let i = 0; i < 200; i++) request(`slide-${i}`);
  // Of 202: solid-js holds on to the last thing it rendered.
  assert.ok((await aliveAfterGc(refs)) <= 1);
  assert.equal(warn.mock.callCount() + error.mock.callCount(), 0);
  assertNoDom();
});
