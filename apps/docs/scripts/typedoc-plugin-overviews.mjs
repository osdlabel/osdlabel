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
//
// Those two packages also get a page per sub-path module (`hooks`,
// `components/Toolbar`). Their re-exports are listed the same way, but the pages
// only hold links, so they are kept out of the site search, where they ranked
// above the guides. scripts/check-search-scope.js checks the built site for that.
//
// The plugin depends on names and events TypeDoc could change, so it throws,
// failing the build, if an overview does not link every export. A warning would
// not do: only `check:typedoc` treats those as errors, and it renders nothing.
import { Application, DeclarationReflection, PageEvent, ReflectionKind } from 'typedoc';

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
 * Whether `model` is a package, whose page is its overview.
 * @param {unknown} model
 * @returns {model is DeclarationReflection}
 */
function isPackage(model) {
  return isModule(model) && model.parent?.isProject() === true;
}

/**
 * @param {unknown} model
 * @returns {model is DeclarationReflection}
 */
function isModule(model) {
  return model instanceof DeclarationReflection && model.kindOf(ReflectionKind.Module);
}

/**
 * Lists the exports a module's page would otherwise leave out.
 * @param {MarkdownThemeContext} context
 * @param {DeclarationReflection} module
 * @param {(message: string) => void} report Called for each problem found.
 * @returns {{ markdown: string; urls: string[] }} The lists, and the URL of
 *   every export of the module, whether listed here or in the page's index.
 */
function renderExportLists(context, module, report) {
  const mainEntry = module.children?.find((c) => c.name === MAIN_ENTRY);
  if (!mainEntry && module.children?.some(isModule)) {
    report(`${module.name} has several entry points, but none is named "${MAIN_ENTRY}"`);
  }
  const exported = [...((mainEntry ?? module).children ?? [])].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  /** @type {string[]} */
  const urls = [];
  /** @type {string[]} */
  const own = [];
  /** @type {Map<string, string[]>} */
  const reexports = new Map();
  for (const child of exported) {
    const target = child.isReference()
      ? /** @type {ReferenceReflection} */ (child).tryGetTargetReflectionDeep()
      : child;
    if (!target || !context.router.hasUrl(target)) {
      report(`${module.name}: the export ${child.name} has no page to link to`);
      continue;
    }
    const url = context.urlTo(target);
    urls.push(url);
    const item = `- [${child.name}](${url})`;
    const declaring = packageOf(target);
    if (declaring === packageOf(module)) {
      // Without a main entry module, the page's index has these already.
      if (mainEntry) own.push(item);
    } else {
      const items = reexports.get(declaring.name) ?? [];
      items.push(item);
      reexports.set(declaring.name, items);
    }
  }

  const md = [];
  if (own.length > 0) md.push(`## Exports of ${module.name}`, own.join('\n'));
  if (reexports.size > 0) md.push('## Re-exports');
  for (const [name, items] of [...reexports].sort(([a], [b]) => a.localeCompare(b))) {
    md.push(`### From ${name}`, items.join('\n'));
  }
  return { markdown: md.join('\n\n'), urls };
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

  // TypeDoc logs an exception thrown while it renders, and the build carries on
  // with half a reference, so problems are collected here and thrown at the end.
  /** @type {string[]} */
  const errors = [];
  /** @param {string} message */
  const report = (message) => void errors.push(message);

  /** The URLs of each package's exports, recorded when its lists render. */
  /** @type {Map<DeclarationReflection, string[]>} */
  const expectedLinks = new Map();

  // typedoc-plugin-markdown, which adds `markdownHooks`, loads after this plugin.
  app.on(Application.EVENT_BOOTSTRAP_END, () => {
    const renderer = /** @type {import('typedoc-plugin-markdown').MarkdownRenderer} */ (
      app.renderer
    );
    renderer.markdownHooks.on('content.end', (context) => {
      const { model } = context.page;
      if (!isModule(model)) return '';
      const { markdown, urls } = renderExportLists(context, model, report);
      if (isPackage(model)) expectedLinks.set(model, urls);
      return markdown;
    });
  });

  // After starlight-typedoc's handler (priority 0), which adds the frontmatter.
  app.renderer.on(
    PageEvent.END,
    (page) => {
      if (!isModule(page.model)) return;
      const contents = page.contents ?? '';
      if (!isPackage(page.model)) {
        if (!contents.startsWith('---\n')) report(`${page.url} has no frontmatter`);
        page.contents = contents.replace('---\n', '---\npagefind: false\n');
        return;
      }
      const missing = expectedLinks
        .get(page.model)
        ?.filter((url) => !contents.includes(`](${url})`));
      if (missing?.length) report(`${page.url} does not link ${missing.join(', ')}`);
    },
    -100,
  );

  app.on(Application.EVENT_GENERATE_OUTPUTS_END, (project) => {
    for (const child of project.children ?? []) {
      if (!expectedLinks.get(child)?.length) report(`no exports were listed for ${child.name}`);
    }
    if (errors.length > 0) {
      throw new Error(`typedoc-plugin-overviews:\n  ${errors.join('\n  ')}`);
    }
    expectedLinks.clear();
  });
}
