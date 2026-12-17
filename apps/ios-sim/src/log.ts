// A timestamped step log. Every line also goes to the current test's buffer,
// which the scenario wrapper saves with the other artifacts on failure.
const t0 = Date.now();
let testLines: string[] | null = null;

export function log(...parts: readonly unknown[]): void {
  const text = parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ');
  const line = `[${((Date.now() - t0) / 1000).toFixed(1)}s] ${text}`;
  if (process.env.IOS_SIM_QUIET !== '1') process.stderr.write(`${line}\n`);
  testLines?.push(line);
}

/** Starts collecting lines for one test; returns the buffer. */
export function beginTestLog(): string[] {
  testLines = [];
  return testLines;
}

export function endTestLog(): void {
  testLines = null;
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
