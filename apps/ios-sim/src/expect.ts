// Minimal assertions that log each passing check, so a failing test's step
// log shows how far it got.
import { log } from './log.ts';

export class ScenarioAssertionError extends Error {
  override readonly name = 'ScenarioAssertionError';
}

export function check(cond: boolean, what: string, detail?: unknown): void {
  if (!cond) {
    throw new ScenarioAssertionError(
      `${what}${detail === undefined ? '' : ` -- got ${JSON.stringify(detail)}`}`,
    );
  }
  log(`ok - ${what}`);
}

export function equal<T>(actual: T, expected: T, what: string): void {
  check(
    JSON.stringify(actual) === JSON.stringify(expected),
    `${what} == ${JSON.stringify(expected)}`,
    actual,
  );
}

export function near(actual: number, expected: number, tolerance: number, what: string): void {
  check(
    Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
    `${what} ~ ${expected} (+-${+tolerance.toFixed(2)})`,
    actual,
  );
}

/** Narrows away null/undefined with a named failure. */
export function defined<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new ScenarioAssertionError(`${what} is missing`);
  return value;
}
