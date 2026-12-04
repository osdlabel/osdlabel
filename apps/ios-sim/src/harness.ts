// The suite's environment: simulator, dev servers, Appium and one Safari
// session, started once and torn down on every exit path.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { remote } from 'webdriverio';
import { config, PACKAGE_DIR } from './config.ts';
import { Device } from './device.ts';
import { log } from './log.ts';
import {
  isListening,
  killAllSync,
  startProcess,
  stopProcess,
  waitHttp,
  type Managed,
} from './procs.ts';
import { boot, deviceState, resolveDevice, shutdownAndVerify } from './sim.ts';

interface State {
  udid: string | null;
  procs: Managed[];
  device: Device | null;
  stopped: boolean;
}

const state: State = { udid: null, procs: [], device: null, stopped: false };

function stopSimulatorSync(): void {
  if (!state.udid || config.keepSimulator) return;
  const final = shutdownAndVerify(state.udid);
  log(`simulator ${state.udid} is ${final}`);
  if (final !== 'Shutdown') process.exitCode = process.exitCode || 1;
}

/** Synchronous last resort for signals and unexpected exits. */
function emergencyStop(): void {
  if (state.stopped) return;
  state.stopped = true;
  killAllSync();
  stopSimulatorSync();
}

let handlersInstalled = false;
function installExitHandlers(): void {
  if (handlersInstalled) return;
  handlersInstalled = true;
  process.once('exit', emergencyStop);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) {
    process.once(sig, () => {
      log(`${sig}: tearing down`);
      emergencyStop();
      process.exit(130);
    });
  }
}

async function startDevServers(): Promise<void> {
  for (const app of config.apps) {
    const url = `${app.baseUrl}/`;
    if (await isListening(url)) {
      if (config.startServers) {
        throw new Error(
          `port ${app.port} is already serving; stop it or set IOS_SIM_START_SERVERS=0`,
        );
      }
      log(`reusing ${app.name} dev server at ${url}`);
      continue;
    }
    if (!config.startServers) throw new Error(`no ${app.name} dev server at ${url}`);
    state.procs.push(
      startProcess(
        `vite-${app.name}`,
        'pnpm',
        ['exec', 'vite', '--host', '127.0.0.1', '--port', String(app.port), '--strictPort'],
        { cwd: app.dir, logFile: join(config.artifactsDir, `vite-${app.name}.log`) },
      ),
    );
  }
  await Promise.all(config.apps.map((app) => waitHttp(`${app.baseUrl}/`, 240_000)));
}

async function startAppium(): Promise<void> {
  const url = `http://127.0.0.1:${config.appiumPort}/status`;
  if (await isListening(url)) {
    if (config.startAppium) {
      throw new Error(
        `Appium port ${config.appiumPort} is taken; stop it or set IOS_SIM_START_APPIUM=0`,
      );
    }
    log(`reusing Appium on ${config.appiumPort}`);
    return;
  }
  state.procs.push(
    startProcess(
      'appium',
      join(PACKAGE_DIR, 'node_modules', '.bin', 'appium'),
      ['--port', String(config.appiumPort), '--log-timestamp', '--log-no-colors'],
      {
        cwd: PACKAGE_DIR,
        env: { APPIUM_HOME: join(PACKAGE_DIR, '.appium') },
        logFile: join(config.artifactsDir, 'appium.log'),
      },
    ),
  );
  // Appium loads the XCUITest driver before it listens. On a hosted runner
  // that took 60.4 s once (run 47342226752), just past the 60 s this waited,
  // and the whole suite was cancelled; locally it takes a few seconds.
  await waitHttp(url, 240_000);
}

async function openSafari(udid: string): Promise<Device> {
  const caps: Record<string, unknown> = {
    platformName: 'iOS',
    browserName: 'Safari',
    'appium:automationName': 'XCUITest',
    'appium:udid': udid,
    'appium:platformVersion': config.osVersion,
    'appium:orientation': 'PORTRAIT',
    'appium:newCommandTimeout': 600,
    'appium:wdaLaunchTimeout': 900_000,
    'appium:wdaConnectionTimeout': 900_000,
    'appium:wdaLocalPort': config.wdaPort,
    'appium:safariInitialUrl': 'about:blank',
    'appium:isHeadless': false,
  };
  if (config.wdaDerivedDataPath) caps['appium:derivedDataPath'] = config.wdaDerivedDataPath;
  const started = Date.now();
  const driver = await remote({
    hostname: '127.0.0.1',
    port: config.appiumPort,
    logLevel: 'warn',
    connectionRetryTimeout: 900_000,
    connectionRetryCount: 0,
    capabilities: caps as WebdriverIO.Capabilities,
  });
  log(`Safari session in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  return new Device(driver, udid);
}

export async function startEnvironment(): Promise<Device> {
  installExitHandlers();
  mkdirSync(config.artifactsDir, { recursive: true });
  const udid = resolveDevice();
  state.udid = udid;
  const tBoot = Date.now();
  boot(udid);
  log(`simulator booted in ${((Date.now() - tBoot) / 1000).toFixed(1)} s`);
  await Promise.all([startDevServers(), startAppium()]);
  log('dev servers and Appium are up');
  state.device = await openSafari(udid);
  writeFileSync(
    join(config.artifactsDir, 'environment.json'),
    JSON.stringify({ udid, apps: config.apps, osVersion: config.osVersion }, null, 2),
  );
  return state.device;
}

/**
 * The session, checked before each test. If the previous test left it dead
 * (WebDriverAgent crashed, Safari went away), a new one is opened so that one
 * broken test does not fail every later one. This is not a retry: the test
 * that broke it has already been reported.
 */
export async function healthyDevice(): Promise<Device> {
  const current = state.device;
  if (!current || !state.udid) throw new Error('environment not started');
  const alive = await Promise.race([
    current.driver.getContexts().then(
      () => true,
      () => false,
    ),
    new Promise<boolean>((r) => setTimeout(() => r(false), 60_000)),
  ]);
  if (alive) return current;
  log('the WebDriver session is dead; opening a new one');
  await current.driver.deleteSession().catch(() => undefined);
  state.device = await openSafari(state.udid);
  return state.device;
}

export async function stopEnvironment(): Promise<void> {
  if (state.stopped) return;
  if (state.device) {
    await state.device.driver
      .deleteSession()
      .catch((e: unknown) => log('deleteSession:', String(e)));
    state.device = null;
  }
  // Appium first (it owns WebDriverAgent's xcodebuild), then the dev servers.
  for (const p of [...state.procs].reverse()) await stopProcess(p);
  state.procs = [];
  state.stopped = true;
  stopSimulatorSync();
  if (state.udid) log(`final simulator state: ${deviceState(state.udid)}`);
}
