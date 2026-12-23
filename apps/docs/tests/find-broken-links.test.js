import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findBrokenLinks, parsePage } from '../scripts/lib/find-broken-links.js';

const siteUrl = 'https://example.com/base/';

/**
 * The broken links of a site whose `guides/a/` page has the body `html`.
 * @param {string} html
 */
function check(html) {
  const pages = new Map([
    ['index.html', '<h1 id="_top">Home</h1>'],
    ['guides/a/index.html', html],
    ['guides/b/index.html', '<h2 id="setup">Setup</h2><h2 id="café">Café</h2>'],
  ]);
  const files = new Set([...pages.keys(), 'favicon.svg']);
  return findBrokenLinks({ pages, files, siteUrl }).map(({ link, reason }) => [link, reason]);
}

test('accepts links to existing pages, files and headings', () => {
  assert.deepEqual(
    check(
      '<p id="here"></p><a href="/base/"></a><a href="/base"></a><a href="/base/guides/b/"></a>' +
        '<a href="/base/guides/b"></a><a href="../b/#setup"></a><a href="/base/guides/b/?q=1"></a>' +
        '<a href="#here"></a><a href="#top"></a><a href="#"></a><img src="/base/favicon.svg">' +
        '<a href="https://example.com/base/guides/b/"></a><a href="/base/guides/b/#caf%C3%A9"></a>',
    ),
    [],
  );
});

test('flags a page that does not exist', () => {
  assert.deepEqual(check('<a href="/base/api/readme/">x</a>'), [
    ['/base/api/readme/', 'no such page or file'],
  ]);
});

test('flags a directory that holds pages but is not one', () => {
  assert.deepEqual(check('<a href="/base/guides/">x</a>'), [
    ['/base/guides/', 'no such page or file'],
  ]);
});

test('flags a link that leaves out the base path', () => {
  const reason = "outside the site's base path /base/";
  assert.deepEqual(check('<a href="/guides/b/">x</a><link rel="icon" href="/basefavicon.svg">'), [
    ['/guides/b/', reason],
    ['/basefavicon.svg', reason],
  ]);
});

test('flags a heading that does not exist, on this page or another', () => {
  assert.deepEqual(check('<a href="/base/guides/b/#gone">x</a><a href="#gone">y</a>'), [
    ['/base/guides/b/#gone', 'no element with id "gone"'],
    ['#gone', 'no element with id "gone"'],
  ]);
});

test('is case-sensitive, as the host is', () => {
  assert.deepEqual(check('<a href="/base/guides/B/">x</a>'), [
    ['/base/guides/B/', 'no such page or file'],
  ]);
});

test('ignores other sites, other schemes and canonical URLs', () => {
  assert.deepEqual(
    check(
      '<a href="https://other.example/base/x/"></a><a href="mailto:a@example.com"></a>' +
        '<img src="data:image/png;base64,AA=="><link rel="canonical" href="https://example.com/base/404/">',
    ),
    [],
  );
});

test('ignores another site on the same host, but not a missing base path', () => {
  assert.deepEqual(
    check(
      '<a href="https://example.com/other/"></a><a href="//example.com/other/"></a>' +
        '<a href="/other/"></a>',
    ),
    [['/other/', "outside the site's base path /base/"]],
  );
});

test('reports a link repeated on one page once', () => {
  assert.equal(check('<a href="/base/x/">1</a><a href="/base/x/">2</a>').length, 1);
});

test('ignores links in comments, script bodies and escaped code samples', () => {
  assert.deepEqual(
    check(
      '<!-- <a href="/base/x/"> --><script>const s = \'<a href="/base/y/">\';</script>' +
        '<pre><code>&lt;a href="/base/z/"&gt;</code></pre>',
    ),
    [],
  );
});

test('parses attributes in any quoting, past a `>` in an earlier value', () => {
  const { links, ids } = parsePage(
    '<a title="a > b" href=\'/x/?a=1&amp;b=2\' id=one>x</a><script src="/s.js" id="two"></script>',
  );
  assert.deepEqual(links, ['/x/?a=1&b=2', '/s.js']);
  assert.deepEqual([...ids], ['one', 'two']);
});

test('a tag inside an attribute value neither opens nor closes a skipped element', () => {
  // Expressive Code leaves `<` unescaped in `data-code`.
  const { links, ids } = parsePage(
    '<button data-code="<Script src=\'/sample.js\' />\n<!-- "></button>' +
      '<h2 id="lost">Lost</h2><a href="/lost/">x</a>' +
      '<script data-x="</script>">const s = \'<a href="/js/">\';</script><h2 id="after">After</h2>',
  );
  assert.deepEqual(links, ['/lost/']);
  assert.deepEqual([...ids], ['lost', 'after']);
});
