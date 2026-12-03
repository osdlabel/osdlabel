# Pointer recorder: working notes (delete in the final commit)

## Done

- WIP from predecessor committed: recorder module, schema, wiring in both App.tsx, turbo inputs, valibot dep.

## Next

- install/build, typecheck recorder; replayer helper; spec; fixtures; guide; mutation check.
- Schema: view snapshot now has anchor + probeX + probeY (full affine incl. flip). Recorder API gained exportAnnotations().
- Replayer helper: tests/e2e/helpers/pointer-replay.ts. Decision: synthetic in-page DOM events (not CDP). Library/OSD never check isTrusted.
- @types/node added (catalog + apps/dev devDep) for node:fs in the replayer/spec.
- Playwright browsers: PLAYWRIGHT_BROWSERS_PATH=$SCRATCH/pw (symlinks 1223 -> /opt/pw-browsers/\*-1243).
- Mutation checks done: pen-beats-finger disabled -> pen fixture fails (expected 1, got 0). Cancel dropped -> touch fixture fails once it got a follow-up stroke (bbox 222x92 -> 497x298); before that addition it passed (pending press never committed within the take). segmentation-brush "palm the platform rejects paints nothing" passes under the dropped-cancel mutation. dist restored.
- Next: README guide in fixtures dir, gates (typecheck/lint, prettier, 4 specs x 2 apps, new spec x3 per app), final commit removing notes.
