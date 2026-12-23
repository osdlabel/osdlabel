/**
 * Checks which module pages of the API reference the site search indexes. Used
 * by `scripts/check-search-scope.js`.
 *
 * A package's overview must be searchable. The page of a sub-path module
 * (`@osdlabel/react/hooks`) must not: it only holds links, and dozens of them
 * pushed the guides down the results.
 */

const MODULE_PAGE = /^api\/reference\/(.+)\/readme\/index\.html$/;
// Starlight marks the content of a page to index with this attribute, and
// Pagefind skips every page without it once any page has it.
const INDEXED = /<[a-z][^>]*\sdata-pagefind-body[\s=>]/i;

/**
 * @param {ReadonlyMap<string, string>} pages HTML by path in the output directory.
 * @param {readonly string[]} packageNames The documented packages, e.g. `@osdlabel/react`.
 * @returns {string[]}
 */
export function findSearchScopeErrors(pages, packageNames) {
  const overviews = new Set(
    packageNames.map((name) => `api/reference/${name.replace(/^@/, '')}/readme/index.html`),
  );
  const errors = [...overviews]
    .filter((path) => !pages.has(path))
    .map((path) => `${path}: the package has no overview page`);
  for (const [path, html] of pages) {
    if (!MODULE_PAGE.test(path)) continue;
    const isIndexed = INDEXED.test(html);
    if (overviews.has(path) && !isIndexed) {
      errors.push(`${path}: a package overview is missing from the search`);
    } else if (!overviews.has(path) && isIndexed) {
      errors.push(`${path}: a sub-path module page is in the search`);
    }
  }
  return errors;
}
