# Pointer recorder: working notes (delete in the final commit)

## Done
- WIP from predecessor committed: recorder module, schema, wiring in both App.tsx, turbo inputs, valibot dep.

## Next
- install/build, typecheck recorder; replayer helper; spec; fixtures; guide; mutation check.
- Schema: view snapshot now has anchor + probeX + probeY (full affine incl. flip). Recorder API gained exportAnnotations().
- Replayer helper: tests/e2e/helpers/pointer-replay.ts. Decision: synthetic in-page DOM events (not CDP). Library/OSD never check isTrusted.
- @types/node added (catalog + apps/dev devDep) for node:fs in the replayer/spec.
- Playwright browsers: PLAYWRIGHT_BROWSERS_PATH=$SCRATCH/pw (symlinks 1223 -> /opt/pw-browsers/*-1243).
