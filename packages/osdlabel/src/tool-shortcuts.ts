import type { ToolDescriptor, ToolRegistry } from '@osdlabel/annotation';
import type { KeyboardShortcutMap } from '@osdlabel/viewer-api';

/** `tool`'s key in `shortcuts`, or `undefined` if it has none there. */
export function shortcutOf(
  tool: ToolDescriptor,
  shortcuts: KeyboardShortcutMap,
): string | undefined {
  // A registered tool's shortcut name is a string the map's type cannot list.
  const byName = shortcuts as unknown as Readonly<Record<string, string | undefined>>;
  return tool.shortcut && byName[tool.shortcut.name];
}

/** The default keys of `registry`'s tools, by shortcut name. */
export function defaultShortcutsOf(registry: ToolRegistry): Readonly<Record<string, string>> {
  return Object.fromEntries(
    registry.tools.flatMap(({ shortcut }) =>
      shortcut ? [[shortcut.name, shortcut.defaultKey] as const] : [],
    ),
  );
}
