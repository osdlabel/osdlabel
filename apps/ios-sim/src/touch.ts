// Native multi-finger gestures as W3C pointer actions for XCUITest.
//
// A gesture is a list of frames. Each frame lasts `ms` and gives, for every
// finger, where it is at the END of the frame (or null: not touching). The
// builder turns that into one W3C pointer source per contact, because the
// spike found that WebDriverAgent delivers only the first press of a source
// that presses twice. Every frame becomes exactly three actions per source,
// one carrying the frame's duration and two of zero duration, so all sources
// stay aligned whether the synthesizer counts ticks or sums durations:
//
//   finger keeps touching:  move(ms, p)   pause(0)     pause(0)
//   finger lands at p:      pause(ms)     move(0, p)   down
//   finger lifts:           pause(ms)     pause(0)     up
//   finger stays up:        pause(ms)     pause(0)     pause(0)
//
// So a landing or a lift happens at the end of its frame, and a finger that
// keeps touching moves linearly to its new point over the frame.

export interface Point {
  readonly x: number;
  readonly y: number;
}

export type Contact = Point | null;

export interface Frame {
  readonly ms: number;
  readonly contacts: readonly Contact[];
}

interface PauseAction {
  readonly type: 'pause';
  readonly duration: number;
}
interface MoveAction {
  readonly type: 'pointerMove';
  readonly duration: number;
  readonly x: number;
  readonly y: number;
  readonly origin: 'viewport';
}
interface ButtonAction {
  readonly type: 'pointerDown' | 'pointerUp';
  readonly button: 0;
}
type PointerAction = PauseAction | MoveAction | ButtonAction;

export interface PointerSource {
  readonly type: 'pointer';
  readonly id: string;
  readonly parameters: { readonly pointerType: 'touch' };
  readonly actions: readonly PointerAction[];
}

const pause = (duration: number): PauseAction => ({ type: 'pause', duration });
const move = (p: Point, duration: number): MoveAction => ({
  type: 'pointerMove',
  duration: Math.max(0, Math.round(duration)),
  x: Math.round(p.x),
  y: Math.round(p.y),
  origin: 'viewport',
});

/** Converts frames into W3C pointer sources; `map` turns page points into native ones. */
export function framesToSources(
  frames: readonly Frame[],
  map: (p: Point) => Point = (p) => p,
): PointerSource[] {
  const fingers = Math.max(0, ...frames.map((f) => f.contacts.length));
  const sources: PointerSource[] = [];
  for (let finger = 0; finger < fingers; finger++) {
    const at = (k: number): Contact => (k < 0 ? null : (frames[k]?.contacts[finger] ?? null));
    // Split this finger's timeline into contacts: maximal runs of touching frames.
    let k = 0;
    let contactNo = 0;
    while (k < frames.length) {
      if (at(k) === null) {
        k++;
        continue;
      }
      const start = k;
      while (k < frames.length && at(k) !== null) k++;
      const end = k; // first frame not touching, or frames.length
      const actions: PointerAction[] = [];
      for (let j = 0; j < frames.length; j++) {
        const ms = frames[j]!.ms;
        const inside = j >= start && j < end;
        const wasInside = j - 1 >= start && j - 1 < end;
        const p = at(j);
        if (inside && wasInside && p) {
          actions.push(move(map(p), ms), pause(0), pause(0));
        } else if (inside && p) {
          actions.push(pause(ms), move(map(p), 0), { type: 'pointerDown', button: 0 });
        } else if (wasInside) {
          actions.push(pause(ms), pause(0), { type: 'pointerUp', button: 0 });
        } else {
          actions.push(pause(ms), pause(0), pause(0));
        }
      }
      // A contact still down after the last frame is lifted.
      if (end === frames.length) actions.push(pause(0), pause(0), { type: 'pointerUp', button: 0 });
      sources.push({
        type: 'pointer',
        id: `finger${finger}-${contactNo++}`,
        parameters: { pointerType: 'touch' },
        actions,
      });
    }
  }
  // Pad every source to the same length (the ones without a trailing lift).
  const longest = Math.max(0, ...sources.map((s) => s.actions.length));
  return sources.map((s) =>
    s.actions.length === longest
      ? s
      : {
          ...s,
          actions: [
            ...s.actions,
            ...Array.from({ length: longest - s.actions.length }, () => pause(0)),
          ],
        },
  );
}

export function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** `steps` points from a (exclusive) to b (inclusive). */
export function segment(a: Point, b: Point, steps: number): Point[] {
  return Array.from({ length: steps }, (_, i) => lerp(a, b, (i + 1) / steps));
}

/**
 * A polyline path resampled into points about `stepPx` apart, starting at
 * its first point (where a drag built from it presses).
 */
export function path(points: readonly Point[], stepPx = 12): Point[] {
  const first = points[0];
  const out: Point[] = first ? [first] : [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / stepPx));
    out.push(...segment(a, b, n));
  }
  return out;
}

/** One finger: press, follow `points`, lift. */
/** How long fingers rest at their last point before a drag or pinch lifts. */
export const END_HOLD_MS = 150;

export function dragFrames(
  points: readonly Point[],
  opts: { readonly stepMs?: number; readonly pressMs?: number; readonly holdMs?: number } = {},
): Frame[] {
  const [first, ...rest] = points;
  if (!first) throw new Error('drag needs at least one point');
  const frames: Frame[] = [
    { ms: 0, contacts: [first] },
    { ms: opts.pressMs ?? 80, contacts: [first] },
  ];
  for (const p of rest) frames.push({ ms: opts.stepMs ?? 20, contacts: [p] });
  // Rest at the end before lifting: WebDriverAgent can lift a finger before
  // its last interpolated moves reach the page, which cut drags short by a
  // few px (and left a pinch's fingers asymmetric).
  frames.push({ ms: opts.holdMs ?? END_HOLD_MS, contacts: [rest.at(-1) ?? first] });
  frames.push({ ms: 0, contacts: [null] });
  return frames;
}

export function tapFrames(p: Point, holdMs = 60): Frame[] {
  return [
    { ms: 0, contacts: [p] },
    { ms: holdMs, contacts: [null] },
  ];
}

/** Two fingers on a horizontal line through `c`, from separation d0 to d1. */
export function pinchFrames(
  c: Point,
  d0: number,
  d1: number,
  opts: { readonly steps?: number; readonly durationMs?: number } = {},
): Frame[] {
  // WebDriverAgent interpolates each move, so a few frames make a smooth
  // pinch; each frame costs about a second of wall time.
  const steps = opts.steps ?? 6;
  const at = (d: number): Contact[] => [
    { x: c.x - d / 2, y: c.y },
    { x: c.x + d / 2, y: c.y },
  ];
  const frames: Frame[] = [
    { ms: 0, contacts: at(d0) },
    { ms: 80, contacts: at(d0) },
  ];
  for (let i = 1; i <= steps; i++) {
    frames.push({
      ms: (opts.durationMs ?? 600) / steps,
      contacts: at(d0 + ((d1 - d0) * i) / steps),
    });
  }
  frames.push({ ms: END_HOLD_MS, contacts: at(d1) });
  frames.push({ ms: 0, contacts: [null, null] });
  return frames;
}

/** Two fingers `gap` apart, both moving by `delta`. */
export function twoFingerPanFrames(
  c: Point,
  delta: Point,
  opts: { readonly gap?: number; readonly steps?: number; readonly durationMs?: number } = {},
): Frame[] {
  const gap = opts.gap ?? 160;
  const steps = opts.steps ?? 6;
  const at = (t: number): Contact[] => [
    { x: c.x - gap / 2 + delta.x * t, y: c.y + delta.y * t },
    { x: c.x + gap / 2 + delta.x * t, y: c.y + delta.y * t },
  ];
  const frames: Frame[] = [
    { ms: 0, contacts: at(0) },
    { ms: 80, contacts: at(0) },
  ];
  for (let i = 1; i <= steps; i++) {
    frames.push({ ms: (opts.durationMs ?? 600) / steps, contacts: at(i / steps) });
  }
  frames.push({ ms: END_HOLD_MS, contacts: at(1) });
  frames.push({ ms: 0, contacts: [null, null] });
  return frames;
}

/**
 * Adds one more finger to an existing gesture: it lands at frame `from`,
 * follows `at(t)` (t from 0 to 1) until frame `to`, and lifts at the end of
 * frame `to`. The other fingers are untouched.
 */
export function withExtraFinger(
  frames: readonly Frame[],
  from: number,
  to: number,
  at: (t: number) => Contact,
): Frame[] {
  if (from < 0 || to >= frames.length - 1 || to <= from) {
    throw new Error(`extra finger frames ${from}..${to} out of 0..${frames.length - 2}`);
  }
  const width = Math.max(...frames.map((f) => f.contacts.length));
  return frames.map((f, k) => {
    const contacts: Contact[] = Array.from({ length: width }, (_, i) => f.contacts[i] ?? null);
    contacts.push(k >= from && k <= to ? at((k - from) / (to - from)) : null);
    return { ms: f.ms, contacts };
  });
}

/**
 * Two independent fingers, each given as a list of [frame-start, point]
 * keyframes would be overkill; instead build frames step by step with this.
 */
export function framesOf(steps: readonly (readonly [number, readonly Contact[]])[]): Frame[] {
  return steps.map(([ms, contacts]) => ({ ms, contacts }));
}

/** Total duration of a frame list in ms. */
export function framesDuration(frames: readonly Frame[]): number {
  return frames.reduce((sum, f) => sum + f.ms, 0);
}
