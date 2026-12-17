// The W3C action builder is pure: its alignment rules are checked here, with
// no simulator.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  dragFrames,
  framesToSources,
  path,
  pinchFrames,
  tapFrames,
  withExtraFinger,
} from '../../src/touch.ts';

const durations = (actions: readonly { type: string; duration?: number }[]): number =>
  actions.reduce(
    (s, a) => s + (a.type === 'pause' || a.type === 'pointerMove' ? (a.duration ?? 0) : 0),
    0,
  );

describe('framesToSources', () => {
  it('turns a tap into one source: land, wait, lift', () => {
    const [src, ...rest] = framesToSources(tapFrames({ x: 10, y: 20 }, 60));
    assert.equal(rest.length, 0);
    const kinds = src!.actions.map((a) => a.type);
    assert.equal(kinds.filter((k) => k === 'pointerDown').length, 1);
    assert.equal(kinds.filter((k) => k === 'pointerUp').length, 1);
    assert.equal(durations(src!.actions), 60);
  });

  it('keeps every source of a pinch the same length and duration', () => {
    const sources = framesToSources(
      pinchFrames({ x: 100, y: 100 }, 50, 200, { steps: 5, durationMs: 500 }),
    );
    assert.equal(sources.length, 2);
    assert.equal(sources[0]!.actions.length, sources[1]!.actions.length);
    assert.equal(durations(sources[0]!.actions), durations(sources[1]!.actions));
  });

  it('gives a finger that lands twice two sources, each pressing once', () => {
    const frames = [
      { ms: 0, contacts: [{ x: 1, y: 1 }] },
      { ms: 50, contacts: [null] },
      { ms: 50, contacts: [{ x: 2, y: 2 }] },
      { ms: 50, contacts: [null] },
    ];
    const sources = framesToSources(frames);
    assert.equal(sources.length, 2);
    for (const s of sources) {
      assert.equal(s.actions.filter((a) => a.type === 'pointerDown').length, 1);
    }
  });

  it('maps every point through the given function', () => {
    const [src] = framesToSources(tapFrames({ x: 10, y: 20 }), (p) => ({
      x: p.x + 1,
      y: p.y + 86,
    }));
    const move = src!.actions.find((a) => a.type === 'pointerMove');
    assert.deepEqual(move && 'x' in move ? { x: move.x, y: move.y } : null, { x: 11, y: 106 });
  });
});

describe('withExtraFinger', () => {
  it('adds a contact that lands and lifts inside the gesture', () => {
    const drag = dragFrames([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 20, y: 0 },
      { x: 30, y: 0 },
    ]);
    const frames = withExtraFinger(drag, 2, 3, (t) => ({ x: 100, y: t * 10 }));
    assert.equal(frames.length, drag.length);
    assert.equal(framesToSources(frames).length, 2);
    assert.throws(() => withExtraFinger(drag, 3, drag.length - 1, () => null));
  });
});

describe('path', () => {
  // A drag presses at its path's first point. path() once dropped it, so
  // every drag pressed one step along: 40 px in for a brush stroke, which
  // made taps on a stroke's start miss and drags end short.
  it('starts at the first point and ends at the last', () => {
    const p = path(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      40,
    );
    assert.deepEqual(p[0], { x: 0, y: 0 });
    assert.deepEqual(p.at(-1), { x: 100, y: 0 });
    assert.ok(p.every((q, i) => i === 0 || q.x - p[i - 1]!.x <= 40));
  });

  it('presses a drag where the path starts', () => {
    const frames = dragFrames(
      path(
        [
          { x: 5, y: 5 },
          { x: 50, y: 5 },
        ],
        10,
      ),
    );
    assert.deepEqual(frames[0]!.contacts[0], { x: 5, y: 5 });
  });
});
