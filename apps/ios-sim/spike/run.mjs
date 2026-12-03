// Self-contained runner: boots the simulator, starts the Solid dev server and
// Appium as child processes, runs a spike script N times (each run in its own
// process and WebDriver session), then stops what it started.
//
//   node run.mjs q4-scenario.mjs 5      # Q7: scenario 4, five times
//   node run.mjs q3-native-touch.mjs    # any other spike script, once
//   KEEP_SIM=1 node run.mjs ...         # leave the simulator booted
import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HERE, OUT, UDID } from './lib.mjs';

const script = process.argv[2] ?? 'q4-scenario.mjs';
const runs = Number(process.argv[3] ?? 1);
const REPO = join(HERE, '..', '..');
const children = [];
const t0 = Date.now();
const since = () => ((Date.now() - t0) / 1000).toFixed(1);

function start(name, cmd, args, cwd, env = {}) {
  const logFile = createWriteStream(join(OUT, `${name}.log`));
  // Own process group, so the whole tree (pnpm -> vite, appium -> WDA
  // xcodebuild) can be signalled at once; a surviving grandchild would keep
  // the log pipes open and this runner alive.
  const child = spawn(cmd, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  });
  child.stdout.pipe(logFile);
  child.stderr.pipe(logFile);
  children.push(child);
  return child;
}

async function waitHttp(url, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${url} did not come up`);
}

function cleanup() {
  for (const c of children) {
    try {
      process.kill(-c.pid, 'SIGTERM');
    } catch {}
    c.stdout.destroy();
    c.stderr.destroy();
    c.unref();
  }
  if (!process.env.KEEP_SIM) {
    // A dying WDA xcodebuild can boot the device again if the shutdown races
    // it: give it a moment, shut down, and repeat once if it came back.
    spawnSync('sleep', ['5']);
    spawnSync('xcrun', ['simctl', 'shutdown', UDID]);
    spawnSync('sleep', ['10']);
    const booted = spawnSync('xcrun', ['simctl', 'list', 'devices', 'booted'], {
      encoding: 'utf8',
    });
    if ((booted.stdout ?? '').includes(UDID)) spawnSync('xcrun', ['simctl', 'shutdown', UDID]);
  }
}
process.on('SIGINT', () => {
  cleanup();
  process.exit(130);
});

try {
  const tBoot = Date.now();
  spawnSync('xcrun', ['simctl', 'boot', UDID]); // "already booted" is fine
  spawnSync('xcrun', ['simctl', 'bootstatus', UDID, '-b']);
  console.log(`[${since()}s] simulator booted in ${((Date.now() - tBoot) / 1000).toFixed(1)}s`);

  start(
    'vite',
    'pnpm',
    ['exec', 'vite', '--host', '--port', '5173', '--strictPort'],
    join(REPO, 'apps', 'dev'),
  );
  start(
    'appium',
    join(HERE, 'node_modules', '.bin', 'appium'),
    ['--port', '4723', '--log-timestamp', '--log-no-colors'],
    HERE,
    {
      APPIUM_HOME: join(HERE, '.appium'),
    },
  );
  await waitHttp('http://127.0.0.1:5173/', 60_000);
  await waitHttp('http://127.0.0.1:4723/status', 60_000);
  console.log(`[${since()}s] dev server and Appium up`);

  const results = [];
  for (let i = 1; i <= runs; i++) {
    const t = Date.now();
    const r = spawnSync('node', [join(HERE, script), `run${i}`], {
      cwd: HERE,
      encoding: 'utf8',
      timeout: 900_000,
    });
    const sec = (Date.now() - t) / 1000;
    const resultLine = (r.stdout ?? '').split('\n').find((l) => l.includes('RESULT')) ?? '';
    results.push({ run: i, exit: r.status, wallSec: sec, resultLine: resultLine.trim() });
    console.log(
      `[${since()}s] run ${i}: exit ${r.status} in ${sec.toFixed(1)}s ${resultLine.trim()}`,
    );
    if (r.status !== 0) console.log((r.stdout ?? '').split('\n').slice(-15).join('\n'), r.stderr);
  }
  writeFileSync(
    join(OUT, `runs-${script.replace(/\.mjs$/, '')}.json`),
    JSON.stringify(results, null, 2),
  );
  const passed = results.filter((r) => r.exit === 0).length;
  console.log(`[${since()}s] ${passed}/${runs} passed`);
  process.exitCode = passed === runs ? 0 : 1;
} finally {
  cleanup();
}
