// @ts-check
// Completes the overview page of each package in the API reference.
//
// The page itself comes from typedoc-plugin-markdown: the package's README,
// then an index of the module's groups. That index leaves out:
//
// - what the package re-exports from other packages. scripts/
//   typedoc-plugin-reexports.mjs keeps those references out of every group,
//   because the sidebar is built from groups, so nothing lists them;
// - the main entry point's exports, in a package with several (`@osdlabel/solid`
//   and `@osdlabel/react`). That entry is a module with an empty name and no
//   page of its own: its URL is the package's overview.
//
// Both are listed here at render time, from the module's children, so the groups
// the sidebar reads stay as they were.
import { Application, ReflectionKind } from 'typedoc';

/** @typedef {import('typedoc').DeclarationReflection} DeclarationReflection */
/** @typedef {import('typedoc').ReferenceReflection} ReferenceReflection */
/** @typedef {import('typedoc-plugin-markdown').MarkdownThemeContext} MarkdownThemeContext */

/** The name TypeDoc gives a multi-entry package's `"."` entry point. */
const MAIN_ENTRY = '';

/**
 * The package module `reflection` belongs to: its ancestor just under the project.
 * @param {import('typedoc').Reflection} reflection
 */
function packageOf(reflection) {
  let current = reflection;
  while (current.parent && !current.parent.isProject()) current = current.parent;
  return current;
}

/**
 * The export lists missing from a package's overview page, as Markdown.
 * @param {MarkdownThemeContext} context
 */
function renderExportLists(context) {
  const packageModule = /** @type {DeclarationReflection} */ (context.page.model);
  if (!packageModule.kindOf(ReflectionKind.Module) || !packageModule.parent?.isProject()) return '';

  const mainEntry = packageModule.children?.find((c) => c.name === MAIN_ENTRY);
  const exported = [...((mainEntry ?? packageModule).children ?? [])].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  /** @type {string[]} */
  const own = [];
  /** @type {Map<string, string[]>} */
  const reexports = new Map();
  for (const child of exported) {
    const target = child.isReference()
      ? /** @type {ReferenceReflection} */ (child).tryGetTargetReflectionDeep()
      : child;
    if (!target || !context.router.hasUrl(target)) continue;
    const item = `- [${child.name}](${context.urlTo(target)})`;
    const declaring = packageOf(target);
    if (declaring === packageModule) {
      // Without a main entry module, the page's index has these already.
      if (mainEntry) own.push(item);
    } else {
      const items = reexports.get(declaring.name) ?? [];
      items.push(item);
      reexports.set(declaring.name, items);
    }
  }

  const md = [];
  if (own.length > 0) md.push(`## Exports of ${packageModule.name}`, own.join('\n'));
  if (reexports.size > 0) md.push('## Re-exports');
  for (const [name, items] of [...reexports].sort(([a], [b]) => a.localeCompare(b))) {
    md.push(`### From ${name}`, items.join('\n'));
  }
  return md.join('\n\n');
}

/** @param {Application} app */
export function load(app) {
  app.on(Application.EVENT_PROJECT_REVIVE, (project) => {
    for (const packageModule of project.children ?? []) {
      // The page is already titled with the package's name.
      const heading = packageModule.readme?.[0];
      if (heading) heading.text = heading.text.replace(/^\s*# .*\n+/, '');

      // Would be listed as a link with no text, back to the page it is on.
      for (const group of packageModule.groups ?? []) {
        group.children = group.children.filter((c) => c.name !== MAIN_ENTRY);
      }
    }
  });

  // typedoc-plugin-markdown, which adds `markdownHooks`, loads after this plugin.
  app.on(Application.EVENT_BOOTSTRAP_END, () => {
    const renderer = /** @type {import('typedoc-plugin-markdown').MarkdownRenderer} */ (
      app.renderer
    );
    renderer.markdownHooks.on('content.end', renderExportLists);
  });
}
