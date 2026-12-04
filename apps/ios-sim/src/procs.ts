// Child processes (dev servers, Appium), each in its own process group so the
// whole tree (pnpm -> vite, appium -> xcodebuild) can be signalled at once. A
// surviving grandchild would otherwise keep log pipes open and the run alive.
import { spawn, type ChildProcess } from 'node:child_process';
import { createWriteStream, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { log } from './log.ts';

export interface Managed {
  readonly name: string;
  readonly child: ChildProcess;
  readonly logFile: string;
}

const running = new Set<Managed>();

export function startProcess(
  name: string,
  cmd: string,
  args: readonly string[],
  opts: { readonly cwd: string; readonly env?: Record<string, string>; readonly logFile: string },
): Managed {
  mkdirSync(dirname(opts.logFile), { recursive: true });
  const out = createWriteStream(opts.logFile);
  const child = spawn(cmd, [...args], {
    cwd: opts.cwd,
    env: { ...process.env, ...opts.env },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  child.stdout?.pipe(out);
  child.stderr?.pipe(out);
  const managed: Managed = { name, child, logFile: opts.logFile };
  running.add(managed);
  child.on('exit', (code, signal) => {
    running.delete(managed);
    log(`${name} exited (${signal ?? code})`);
  });
  log(`started ${name} (pid ${child.pid}), log ${opts.logFile}`);
  return managed;
}

function signalGroup(m: Managed, signal: NodeJS.Signals): void {
  if (m.child.pid === undefined) return;
  try {
    process.kill(-m.child.pid, signal);
  } catch {
    // Already gone.
  }
}

/** SIGTERM to the group, then SIGKILL after `graceMs` if it is still alive. */
export async function stopProcess(m: Managed, graceMs = 8000): Promise<void> {
  if (m.child.exitCode !== null || m.child.signalCode !== null) return;
  const exited = new Promise<void>((r) => m.child.once('exit', () => r()));
  signalGroup(m, 'SIGTERM');
  const timer = new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), graceMs));
  if ((await Promise.race([exited, timer])) === 'timeout') {
    log(`${m.name} ignored SIGTERM; killing`);
    signalGroup(m, 'SIGKILL');
  }
  m.child.stdout?.destroy();
  m.child.stderr?.destroy();
}

/** Last-resort synchronous kill of everything still running (exit handlers). */
export function killAllSync(): void {
  for (const m of running) {
    signalGroup(m, 'SIGKILL');
  }
  running.clear();
}

export async function waitHttp(url: string, timeoutMs: number): Promise<void> {
  const end = Date.now() + timeoutMs;
  let last = '';
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
      last = `HTTP ${r.status}`;
    } catch (e) {
      last = String(e);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${url} did not come up in ${timeoutMs} ms (${last})`);
}

export async function isListening(url: string): Promise<boolean> {
  try {
    return (await fetch(url)).ok;
  } catch {
    return false;
  }
}
