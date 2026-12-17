// The simulator, through `xcrun simctl`: find or create the device, boot it,
// screenshot it, and shut it down so that it stays down.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { config } from './config.ts';
import { log } from './log.ts';

interface SimctlDevice {
  readonly udid: string;
  readonly name: string;
  readonly state: string;
  readonly isAvailable?: boolean;
  readonly deviceTypeIdentifier?: string;
}

interface SimctlRuntime {
  readonly identifier: string;
  readonly version: string;
  readonly isAvailable: boolean;
  readonly name: string;
}

interface SimctlDeviceType {
  readonly identifier: string;
  readonly name: string;
}

function simctl(args: readonly string[], timeoutMs = 120_000): string {
  const r = spawnSync('xcrun', ['simctl', ...args], { encoding: 'utf8', timeout: timeoutMs });
  if (r.error) throw r.error;
  if (r.status !== 0) {
    throw new Error(`simctl ${args.join(' ')} exited ${r.status}: ${r.stderr.trim()}`);
  }
  return r.stdout;
}

function simctlJson<T>(args: readonly string[]): T {
  return JSON.parse(simctl([...args, '-j'])) as T;
}

function runtimes(): readonly SimctlRuntime[] {
  return simctlJson<{ runtimes: SimctlRuntime[] }>(['list', 'runtimes']).runtimes.filter(
    (r) => r.isAvailable && r.identifier.includes('SimRuntime.iOS'),
  );
}

/** The newest available iOS runtime whose version starts with `prefix`. */
export function findRuntime(prefix: string): SimctlRuntime | undefined {
  const matching = runtimes().filter(
    (r) => r.version === prefix || r.version.startsWith(`${prefix}.`),
  );
  return matching.sort((a, b) => b.version.localeCompare(a.version, 'en', { numeric: true }))[0];
}

/**
 * The UDID of the configured device: `SIM_UDID` if set, else the device named
 * `SIM_DEVICE` on a runtime matching `SIM_OS`, created when missing.
 */
export function resolveDevice(): string {
  if (config.udid) return config.udid;
  const runtime = findRuntime(config.osVersion);
  if (!runtime) {
    const have = runtimes()
      .map((r) => r.version)
      .join(', ');
    throw new Error(`no iOS ${config.osVersion} simulator runtime (installed: ${have || 'none'})`);
  }
  const devices = simctlJson<{ devices: Record<string, SimctlDevice[]> }>([
    'list',
    'devices',
    'available',
  ]).devices[runtime.identifier];
  const found = devices?.find((d) => d.name === config.deviceName);
  if (found) {
    log(`simulator: ${found.name} (${found.udid}) on iOS ${runtime.version}`);
    return found.udid;
  }
  if (!config.createDevice) {
    throw new Error(`no "${config.deviceName}" on iOS ${runtime.version}, and SIM_CREATE=0`);
  }
  const type = simctlJson<{ devicetypes: SimctlDeviceType[] }>([
    'list',
    'devicetypes',
  ]).devicetypes.find((t) => t.name === config.deviceName);
  if (!type) throw new Error(`Xcode has no device type "${config.deviceName}"`);
  const udid = simctl(['create', config.deviceName, type.identifier, runtime.identifier]).trim();
  log(`simulator: created ${config.deviceName} (${udid}) on iOS ${runtime.version}`);
  return udid;
}

export function deviceState(udid: string): string {
  const all = simctlJson<{ devices: Record<string, SimctlDevice[]> }>(['list', 'devices']).devices;
  for (const list of Object.values(all)) {
    const d = list.find((x) => x.udid === udid);
    if (d) return d.state;
  }
  return 'Unknown';
}

export function boot(udid: string): void {
  // CoreSimulator sometimes fails a boot with "launchd_sim may have crashed or
  // quit responding" (seen once, right after a previous run's shutdown); a
  // second attempt a little later boots normally, so try three times.
  for (let attempt = 1; deviceState(udid) !== 'Booted'; attempt++) {
    const r = spawnSync('xcrun', ['simctl', 'boot', udid], { encoding: 'utf8' });
    // "Unable to boot device in current state: Booted" is a race we accept.
    if (r.status === 0 || r.stderr.includes('Booted')) break;
    if (attempt >= 3) throw new Error(`simctl boot failed: ${r.stderr.trim()}`);
    log(`simctl boot failed (attempt ${attempt}), retrying: ${r.stderr.trim().split('\n')[0]}`);
    spawnSync('xcrun', ['simctl', 'shutdown', udid], { stdio: 'ignore' });
    sleepSync(15_000);
  }
  simctl(['bootstatus', udid, '-b'], 600_000);
}

export function screenshot(udid: string, file: string): boolean {
  mkdirSync(dirname(file), { recursive: true });
  const r = spawnSync('xcrun', ['simctl', 'io', udid, 'screenshot', file], {
    stdio: 'ignore',
    timeout: 30_000,
  });
  return r.status === 0;
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * Shuts the device down and checks that it stays down. A WebDriverAgent
 * `xcodebuild` that is still dying can boot the device again just after a
 * shutdown (seen once in the spike), so this kills any such process first,
 * then watches the state for `watchMs` and shuts down again if it came back.
 * Synchronous, so exit handlers can call it.
 */
export function shutdownAndVerify(udid: string, watchMs = 15_000): string {
  killWdaProcesses(udid);
  for (let attempt = 1; attempt <= 3; attempt++) {
    if (deviceState(udid) !== 'Shutdown') {
      spawnSync('xcrun', ['simctl', 'shutdown', udid], { stdio: 'ignore', timeout: 120_000 });
    }
    const end = Date.now() + watchMs;
    let rebooted = false;
    while (Date.now() < end) {
      sleepSync(1000);
      if (deviceState(udid) !== 'Shutdown') {
        rebooted = true;
        break;
      }
    }
    if (!rebooted) return 'Shutdown';
    log(`simulator came back up after shutdown (attempt ${attempt}); shutting down again`);
    killWdaProcesses(udid);
  }
  return deviceState(udid);
}

/** Kills any `xcodebuild` still running WebDriverAgent against this device. */
export function killWdaProcesses(udid: string): void {
  const pattern = `xcodebuild.*WebDriverAgent.*${udid}`;
  const found = spawnSync('pgrep', ['-f', pattern], { encoding: 'utf8' });
  if (found.status !== 0 || found.stdout.trim() === '') return;
  log(`killing WebDriverAgent xcodebuild: ${found.stdout.trim().split('\n').join(' ')}`);
  spawnSync('pkill', ['-TERM', '-f', pattern]);
  sleepSync(3000);
  spawnSync('pkill', ['-KILL', '-f', pattern]);
}
