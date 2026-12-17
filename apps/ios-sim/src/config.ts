// Everything the suite reads from the environment, in one place.
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PACKAGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const REPO_DIR = resolve(PACKAGE_DIR, '..', '..');

/** One dev app the suite runs against. */
export interface AppTarget {
  readonly name: 'solid' | 'react';
  /** Workspace directory of the dev app. */
  readonly dir: string;
  readonly port: number;
  readonly baseUrl: string;
}

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${name}=${raw} is not a port`);
  return value;
}

function makeApp(name: AppTarget['name'], dir: string, port: number): AppTarget {
  return { name, dir: join(REPO_DIR, dir), port, baseUrl: `http://localhost:${port}` };
}

// Ports away from the dev apps' defaults (5173/5174), so a developer's own
// `pnpm dev` does not collide with a run.
const ALL_APPS: readonly AppTarget[] = [
  makeApp('solid', 'apps/dev', intEnv('IOS_SIM_SOLID_PORT', 6311)),
  makeApp('react', 'apps/dev-react', intEnv('IOS_SIM_REACT_PORT', 6312)),
];

function selectedApps(): readonly AppTarget[] {
  const raw = process.env.IOS_SIM_APPS;
  if (raw === undefined || raw.trim() === '') return ALL_APPS;
  const names = raw.split(',').map((s) => s.trim());
  const apps = ALL_APPS.filter((a) => names.includes(a.name));
  if (apps.length === 0) throw new Error(`IOS_SIM_APPS=${raw} names no app (solid, react)`);
  return apps;
}

const runId = process.env.IOS_SIM_RUN_ID ?? new Date().toISOString().replace(/[:.]/g, '-');

export const config = {
  /** Simulator device name; resolved to a UDID at start (or set SIM_UDID). */
  deviceName: process.env.SIM_DEVICE ?? 'iPad Pro 11-inch (M5)',
  /** iOS runtime version prefix, e.g. "26.3" or "26". */
  osVersion: process.env.SIM_OS ?? '26.3',
  udid: process.env.SIM_UDID,
  /** Create the device when no matching one exists (CI images may lack it). */
  createDevice: process.env.SIM_CREATE !== '0',
  appiumPort: intEnv('APPIUM_PORT', 4723),
  /** WebDriverAgent's own port on the simulator side. */
  wdaPort: intEnv('WDA_PORT', 8100),
  /** Optional fixed WDA DerivedData folder (CI caches it). */
  wdaDerivedDataPath: process.env.WDA_DERIVED_DATA_PATH,
  apps: selectedApps(),
  runId,
  artifactsDir: join(PACKAGE_DIR, 'artifacts', runId),
  /** Leave the simulator booted afterwards (faster local iteration). */
  keepSimulator: process.env.IOS_SIM_KEEP === '1',
  /** Start the dev servers ourselves, or reuse ones already listening. */
  startServers: process.env.IOS_SIM_START_SERVERS !== '0',
  startAppium: process.env.IOS_SIM_START_APPIUM !== '0',
} as const;
