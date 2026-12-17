// A scenario is one manual-guide entry turned into a test. The wrapper gives
// it a freshly loaded page and, when it fails, saves what is needed to tell a
// library bug from a harness problem: a simulator screenshot, the recorded
// pointer events, the annotations, alerts and the step log.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AppTarget } from './config.ts';
import { config } from './config.ts';
import type { Device } from './device.ts';
import { beginTestLog, endTestLog, log } from './log.ts';
import { AppPage } from './page.ts';

export interface ScenarioContext {
  readonly page: AppPage;
  readonly app: AppTarget;
  /** Saves a named simulator screenshot into this test's artifacts folder. */
  shot(name: string): void;
  /** Records a measured value; written to results.json for every run. */
  note(key: string, value: unknown): void;
}

export interface Scenario {
  /** Guide id, e.g. "I5". */
  readonly id: string;
  readonly title: string;
  /**
   * "both": the scenario exercises binding code (state, toolbar, providers)
   * and runs against Solid and React. "solid": it exercises only shared
   * library code below the bindings, so one app is enough.
   */
  readonly apps: 'both' | 'solid';
  /**
   * Set when the scenario is known to fail because the LIBRARY misbehaves.
   * The test then passes only while the failure reproduces (and says so), so
   * a fix shows up as an unexpected pass. Never set for harness problems.
   */
  readonly knownLibraryFailure?: string;
  readonly run: (ctx: ScenarioContext) => Promise<void>;
}

export interface ScenarioResult {
  readonly id: string;
  readonly app: string;
  readonly pass: boolean;
  readonly expectedFailure: boolean;
  readonly seconds: number;
  readonly error?: string;
  readonly notes: Record<string, unknown>;
}

const results: ScenarioResult[] = [];

export function resultsFile(): string {
  return join(config.artifactsDir, 'results.json');
}

function saveResults(): void {
  mkdirSync(config.artifactsDir, { recursive: true });
  writeFileSync(resultsFile(), JSON.stringify(results, null, 2));
}

const slug = (s: string): string => s.replace(/[^A-Za-z0-9._-]+/g, '-');

/** Runs one scenario on one app; throws (fails the test) on failure. */
export async function runScenario(device: Device, app: AppTarget, s: Scenario): Promise<void> {
  const dir = join(config.artifactsDir, app.name, slug(s.id));
  const lines = beginTestLog();
  const notes: Record<string, unknown> = {};
  const page = new AppPage(device, app);
  let shotNo = 0;
  const ctx: ScenarioContext = {
    page,
    app,
    shot: (name) => {
      mkdirSync(dir, { recursive: true });
      device.shot(join(app.name, slug(s.id), `${String(++shotNo).padStart(2, '0')}-${slug(name)}`));
    },
    note: (key, value) => {
      notes[key] = value;
      log(`note ${key}:`, value);
    },
  };
  const started = Date.now();
  log(`=== ${app.name} ${s.id}: ${s.title}`);
  let error: unknown = null;
  try {
    await s.run(ctx);
  } catch (e) {
    error = e;
  }
  const seconds = +((Date.now() - started) / 1000).toFixed(1);
  const failed = error !== null;
  if (failed) await saveFailureArtifacts(device, page, dir, error, lines);
  endTestLog();

  const expected = s.knownLibraryFailure !== undefined;
  results.push({
    id: s.id,
    app: app.name,
    pass: expected ? failed : !failed,
    expectedFailure: expected,
    seconds,
    ...(failed ? { error: String(error instanceof Error ? error.message : error) } : {}),
    notes,
  });
  saveResults();

  if (expected) {
    if (!failed) {
      throw new Error(
        `${s.id} was expected to fail (${s.knownLibraryFailure}) but passed: the library ` +
          'behaviour changed. If it was fixed, remove knownLibraryFailure.',
      );
    }
    log(`${s.id} failed as expected: ${String(error instanceof Error ? error.message : error)}`);
    return;
  }
  if (failed) throw error;
}

async function saveFailureArtifacts(
  device: Device,
  page: AppPage,
  dir: string,
  error: unknown,
  lines: readonly string[],
): Promise<void> {
  mkdirSync(dir, { recursive: true });
  const write = (name: string, data: unknown): void => {
    writeFileSync(join(dir, name), typeof data === 'string' ? data : JSON.stringify(data, null, 2));
  };
  write('error.txt', error instanceof Error ? `${error.stack ?? error.message}\n` : String(error));
  try {
    device.shot(join(page.app.name, dir.split('/').at(-1) ?? 'x', 'failure'));
  } catch (e) {
    log('failure screenshot failed', String(e));
  }
  // Page reads can fail too (the session may be what broke); each is optional.
  const tryRead = async (name: string, read: () => Promise<unknown>): Promise<void> => {
    try {
      write(name, await read());
    } catch (e) {
      write(`${name}.error.txt`, String(e));
    }
  };
  await tryRead('pointer-events.json', () => page.recordedEvents());
  await tryRead('annotations.json', () => page.annotations());
  await tryRead('alerts.json', () => page.alerts());
  write('steps.log', `${lines.join('\n')}\n`);
}
