/**
 * Post-build guard: fail the docs build if a page links to a page, file or
 * heading of this site that does not exist. Nothing else checks this: TypeDoc
 * validates only `{@link}`s, and Astro none. Links to other sites are not
 * checked, so the result does not depend on the network. Detection lives in
 * `lib/find-broken-links.js`; this file is only the CLI.
 *
 * Usage: node scripts/check-internal-links.js [distDir]   (default: ./dist)
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBrokenLinks } from './lib/find-broken-links.js';

const distDir = resolve(
  process.argv[2] ?? join(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist'),
);
const files = new Set(
  readdirSync(distDir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(distDir, join(entry.parentPath, entry.name)).split(sep).join('/')),
);
const pages = new Map(
  [...files]
    .filter((file) => file.endsWith('.html'))
    .map((file) => [file, readFileSync(join(distDir, file), 'utf8')]),
);
// An empty scan would pass vacuously — e.g. if the output dir moved.
if (pages.size === 0) {
  console.error(`check-internal-links: no HTML files found under ${distDir}`);
  process.exit(1);
}

// The site's URL and base path, from the build itself so that they cannot
// drift from `site` and `base` in astro.config.mjs.
const siteUrl = files.has('sitemap-index.xml')
  ? /<loc>(.*?)sitemap-0\.xml<\/loc>/.exec(
      readFileSync(join(distDir, 'sitemap-index.xml'), 'utf8'),
    )?.[1]
  : undefined;
if (!siteUrl) {
  console.error(`check-internal-links: no site URL in ${join(distDir, 'sitemap-index.xml')}`);
  process.exit(1);
}

const broken = findBrokenLinks({ pages, files, siteUrl });
if (broken.length > 0) {
  console.error(
    `check-internal-links: ${broken.length} broken internal link(s):\n` +
      broken.map(({ page, link, reason }) => `  ${page}: ${link} (${reason})`).join('\n'),
  );
  process.exit(1);
}
console.log(`check-internal-links: ${pages.size} pages OK`);
