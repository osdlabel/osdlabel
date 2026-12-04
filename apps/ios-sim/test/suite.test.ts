// The suite: one simulator, one Safari session, both dev apps. Each scenario
// is a test per app it applies to; node:test reports each one, runs them in
// order, and never retries. Pick scenarios with IOS_SIM_ONLY, a regex matched
// against the scenario id (IOS_SIM_ONLY='^(I5|I13)$'), and apps with
// IOS_SIM_APPS=solid. (node's --test-name-pattern is no use through
// `npm test -- ...`: npm appends it after the file name, where node passes it
// to the script instead of reading it.)
import { after, before, describe, it } from 'node:test';
import { config } from '../src/config.ts';
import { healthyDevice, startEnvironment, stopEnvironment } from '../src/harness.ts';
import { runScenario } from '../src/scenario.ts';
import { SCENARIOS } from './scenarios/index.ts';

const only = process.env.IOS_SIM_ONLY ? new RegExp(process.env.IOS_SIM_ONLY) : null;
const selected = SCENARIOS.filter((s) => !only || only.test(s.id));
if (selected.length === 0) throw new Error(`IOS_SIM_ONLY=${String(only)} matches no scenario`);

before(async () => {
  try {
    await startEnvironment();
  } catch (e) {
    // node:test reports a failed root hook only as every test "cancelled by
    // its parent", without the error, so print it where the run log has it.
    console.error('ios-sim: the environment did not start:', e);
    throw e;
  }
});

after(async () => {
  await stopEnvironment();
});

for (const app of config.apps) {
  describe(`${app.name} (${app.baseUrl})`, () => {
    for (const s of selected) {
      const skip = s.apps === 'solid' && app.name !== 'solid';
      it(
        `${s.id} ${s.title}`,
        {
          skip: skip ? 'binding-independent (the guide runs it on Solid only)' : false,
          timeout: 600_000,
        },
        async () => {
          await runScenario(await healthyDevice(), app, s);
        },
      );
    }
  });
}
