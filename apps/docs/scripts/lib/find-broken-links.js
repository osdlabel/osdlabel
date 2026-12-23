/**
 * Finds internal links in the built site whose page, file or `#fragment` does
 * not exist. Used by `scripts/check-internal-links.js`.
 *
 * It reads the built HTML rather than the Markdown sources, so it covers the
 * generated API reference, and the sidebar and other markup the theme adds.
 *
 * Only `href` and `src` attributes are read. Not covered: `srcset`, `<meta>`
 * URLs such as `og:image`, `url()` in CSS, and links that an island renders
 * only in the browser.
 */

// A comment or an opening tag. Quoted attribute values may contain `>`, so step
// over them explicitly. They may also contain unescaped tags (Expressive Code's
// `data-code` holds the sample's source), so the page is read left to right:
// whatever a tag's attributes hold is consumed with that tag.
const COMMENT_OR_TAG = /<!--[\s\S]*?-->|<([a-z][a-z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
// Elements whose content is not markup of the page.
const NON_MARKUP = new Set(['script', 'style', 'template', 'textarea']);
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
  const tags = new RegExp(COMMENT_OR_TAG);
  for (let match = tags.exec(html); match; match = tags.exec(html)) {
    const [, rawTag, rawAttributes = ''] = match;
    if (rawTag === undefined) continue; // a comment
    const tag = rawTag.toLowerCase();
    if (NON_MARKUP.has(tag)) {
      const end = new RegExp(`</${tag}\\s*>`, 'gi');
      end.lastIndex = tags.lastIndex;
      if (end.test(html)) tags.lastIndex = end.lastIndex;
    }
    /** @type {Record<string, string>} */
    const attributes = {};
    for (const [, name = '', double, single, bare] of rawAttributes.matchAll(ATTRIBUTE)) {
      attributes[name.toLowerCase()] = decodeEntities(double ?? single ?? bare ?? '');
    }
    if (attributes.id) ids.add(attributes.id);
    // A canonical URL is metadata, not a link: the 404 page's names no file.
    const isCanonical = tag === 'link' && attributes.rel === 'canonical';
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
        // With a host it names another site there; without, it is a link to this
        // site that forgot the base path.
        if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(link)) continue;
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
