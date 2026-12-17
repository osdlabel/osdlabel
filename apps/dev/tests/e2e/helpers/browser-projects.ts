import type { Project } from '@playwright/test';

/**
 * The Playwright projects both dev apps' configs run, one per browser engine.
 * `apps/dev/playwright.config.ts` and `apps/dev-react/playwright.config.ts`
 * share this so the two suites always cover the same engines.
 *
 * `E2E_BROWSERS` picks them: a comma-separated list of engine names, or `all`.
 * Unset, it is `chromium`, so a local `pnpm test:e2e` stays as fast as it was;
 * CI sets `chromium,webkit` (see `.github/workflows/ci.yml`). One invocation
 * runs every selected engine through one worker pool and writes one HTML
 * report per app, which is why selection is an environment variable rather
 * than one `--project` run per engine (a second run would overwrite the
 * first's `playwright-report/`). `--project=webkit` still narrows a run whose
 * `E2E_BROWSERS` includes WebKit. Turbo passes the variable through to
 * `test:e2e` (`passThroughEnv` in turbo.json).
 *
 * Only `browserName` is set, not a `devices[...]` descriptor: `Desktop Safari`
 * would also change `deviceScaleFactor` to 2, so the engine would not be the
 * only difference between projects, and the Chromium project would gain a
 * fixed user agent it never had. Both keep Playwright's defaults (1280×720,
 * scale 1), exactly what the single-project configs used.
 */
const ENGINES = {
  chromium: { name: 'chromium', use: { browserName: 'chromium' } },
  webkit: { name: 'webkit', use: { browserName: 'webkit' } },
} as const satisfies Record<string, Project>;

type Engine = keyof typeof ENGINES;

function isEngine(name: string): name is Engine {
  return Object.hasOwn(ENGINES, name);
}

/**
 * The projects `selection` (the value of `E2E_BROWSERS`) names. Taken as an
 * argument because the specs' tsconfig has no Node types; the configs read
 * `process.env`.
 */
export function browserProjects(selection: string | undefined): Project[] {
  const raw = (selection ?? '').trim();
  if (raw === '') return [ENGINES.chromium];
  if (raw === 'all') return Object.values(ENGINES);
  const names = raw.split(',').map((s) => s.trim());
  return names.map((name) => {
    if (!isEngine(name)) {
      throw new Error(
        `E2E_BROWSERS: unknown engine "${name}"; expected a comma-separated list of ${Object.keys(ENGINES).join(', ')}, or "all"`,
      );
    }
    return ENGINES[name];
  });
}
