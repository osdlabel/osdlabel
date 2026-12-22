/**
 * Finds internal links in the built site whose page, file or `#fragment` does
 * not exist. Used by `scripts/check-internal-links.js`.
 *
 * It reads the built HTML rather than the Markdown sources, so it covers the
 * generated API reference, and the sidebar and other markup the theme adds.
 */

// Comments, and the bodies (not the tags) of elements whose text is not markup.
const NON_MARKUP = /<!--[\s\S]*?-->|(<(script|style|template|textarea)\b[^>]*>)[\s\S]*?<\/\2>/gi;
// Quoted attribute values may contain `>`, so step over them explicitly.
const TAG = /<([a-z][a-z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
const ATTRIBUTE = /([^\s=/]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+))/g;
const ENTITIES = { '&amp;': '&', '&#38;': '&', '&#x26;': '&', '&quot;': '"', '&#34;': '"' };

/** @param {string} value */
function decodeEntities(value) {
  return value.replace(
    /&(?:amp|quot|#38|#x26|#34);/gi,
    (entity) => ENTITIES[/** @type {keyof typeof ENTITIES} */ (entity.toLowerCase())],
  );
}

/** @param {string} value */
function decodePercent(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * The link targets and the element ids in `html`.
 * @param {string} html
 * @returns {{ links: string[]; ids: Set<string> }}
 */
export function parsePage(html) {
  /** @type {string[]} */
  const links = [];
  /** @type {Set<string>} */
  const ids = new Set();
  for (const [, tag = '', rawAttributes = ''] of html.replace(NON_MARKUP, '$1').matchAll(TAG)) {
    /** @type {Record<string, string>} */
    const attributes = {};
    for (const [, name = '', double, single, bare] of rawAttributes.matchAll(ATTRIBUTE)) {
      attributes[name.toLowerCase()] = decodeEntities(double ?? single ?? bare ?? '');
    }
    if (attributes.id) ids.add(attributes.id);
    // A canonical URL is metadata, not a link: the 404 page's names no file.
    const isCanonical = tag.toLowerCase() === 'link' && attributes.rel === 'canonical';
    for (const link of [attributes.href, attributes.src]) {
      if (link !== undefined && !isCanonical) links.push(link);
    }
  }
  return { links, ids };
}

/**
 * @param {object} site
 * @param {ReadonlyMap<string, string>} site.pages HTML by path in the output directory, e.g. `guides/index.html`.
 * @param {ReadonlySet<string>} site.files Every path in the output directory, pages included.
 * @param {string} site.siteUrl Where the output directory is served, e.g. `https://example.com/base/`.
 * @returns {{ page: string; link: string; reason: string }[]}
 */
export function findBrokenLinks({ pages, files, siteUrl }) {
  const root = new URL(siteUrl);
  const parsed = new Map([...pages].map(([path, html]) => [path, parsePage(html)]));
  const broken = [];

  for (const [page, { links }] of parsed) {
    const pageUrl = new URL(page.replace(/(^|\/)index\.html$/, '$1'), root);
    for (const link of new Set(links)) {
      if (!URL.canParse(link, pageUrl)) {
        broken.push({ page, link, reason: 'not a valid URL' });
        continue;
      }
      const url = new URL(link, pageUrl);
      if (url.origin !== root.origin) continue;
      // `/base` itself redirects to `/base/`.
      const pathname = `${url.pathname}/` === root.pathname ? root.pathname : url.pathname;
      if (!pathname.startsWith(root.pathname)) {
        broken.push({ page, link, reason: `outside the site's base path ${root.pathname}` });
        continue;
      }
      const path = decodePercent(pathname.slice(root.pathname.length));
      const target = [path, `${path.replace(/\/$/, '')}/index.html`.replace(/^\//, '')].find((p) =>
        files.has(p),
      );
      if (target === undefined) {
        broken.push({ page, link, reason: 'no such page or file' });
        continue;
      }
      const fragment = decodePercent(url.hash.slice(1));
      const ids = parsed.get(target)?.ids;
      // `#top` scrolls to the top of any page.
      if (fragment !== '' && fragment !== 'top' && ids && !ids.has(fragment)) {
        broken.push({ page, link, reason: `no element with id "${fragment}"` });
      }
    }
  }
  return broken;
}
