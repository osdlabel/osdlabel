/**
 * The scripted gestures, as pure functions of progress.
 *
 * A pose depends only on progress `t` (0 at the start, 1 at the end), and the
 * page samples it by elapsed time. Both drawers therefore cover the same path
 * in the same time. A drawer that renders more frames samples it more finely.
 */

export const GESTURES = ['pan-fast', 'pan-slow', 'zoom', 'pan-deep', 'pan-magnified'] as const;
export type Gesture = (typeof GESTURES)[number];

/** A viewer position: the centre in OSD viewport coordinates, and an OSD viewport zoom. */
export interface Pose {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

/** What the trajectories need to know about the image and the cell. */
export interface Scene {
  readonly centerX: number;
  readonly centerY: number;
  /** Cell height divided by cell width. */
  readonly cellAspect: number;
  readonly zooms: Zooms;
}

/** OSD viewport zooms (1 = image width fills the cell). */
export interface Zooms {
  readonly home: number;
  /** Where the overview pans happen: halfway, in levels, from home to deep. */
  readonly pan: number;
  /** One image pixel per CSS pixel, or the deepest zoom osdlabel's options allow. */
  readonly deep: number;
  /** Two CSS pixels per image pixel: past OSD's `smoothTileEdgesMinZoom` (1.1). */
  readonly magnified: number;
}

/** How far a pan swings from the centre, in cell widths and cell heights. */
const PAN_SWING_X = 0.75;
const PAN_SWING_Y = 0.4;
/** The slow pan follows this much of the fast pan's path in the same time. */
const SLOW_FRACTION = 1 / 8;

export function chooseZooms(input: {
  readonly home: number;
  readonly native: number;
  readonly max: number;
}): Zooms {
  const { home, native, max } = input;
  // A small image can be at or past 1:1 when fitted; still leave room to zoom.
  const deep = Math.max(Math.min(native, max), home * 2);
  return {
    home,
    pan: Math.sqrt(home * deep),
    deep,
    magnified: Math.max(native * 2, home * 2),
  };
}

function panPose(scene: Scene, zoom: number, t: number): Pose {
  const width = 1 / zoom;
  const phase = 2 * Math.PI * t;
  return {
    x: scene.centerX + PAN_SWING_X * width * Math.sin(phase),
    y: scene.centerY + PAN_SWING_Y * width * scene.cellAspect * Math.sin(2 * phase),
    zoom,
  };
}

/** A zoom between two levels at a constant rate in levels per second. */
export function zoomBetween(scene: Scene, from: number, to: number, t: number): Pose {
  return { x: scene.centerX, y: scene.centerY, zoom: from * (to / from) ** t };
}

export function poseAt(gesture: Gesture, scene: Scene, t: number): Pose {
  const { home, pan, deep, magnified } = scene.zooms;
  switch (gesture) {
    case 'pan-fast':
      return panPose(scene, pan, t);
    case 'pan-slow':
      return panPose(scene, pan, t * SLOW_FRACTION);
    case 'pan-deep':
      return panPose(scene, deep, t);
    case 'pan-magnified':
      return panPose(scene, magnified, t);
    case 'zoom':
      // In, then back out, easing at both ends.
      return zoomBetween(scene, home, deep, (1 - Math.cos(2 * Math.PI * t)) / 2);
  }
}

/** The zooms the cold zoom-in stops at, in equal steps from home (excluded) to deep. */
export function coldZoomStops(zooms: Zooms, maxStops = 4): readonly number[] {
  const levels = Math.log2(zooms.deep / zooms.home);
  const n = Math.max(1, Math.min(maxStops, Math.round(levels)));
  return Array.from({ length: n }, (_, i) => zooms.home * 2 ** ((levels * (i + 1)) / n));
}

/**
 * Where to stop and load tiles so that the whole gesture then runs from the
 * cache. OSD starts one tile load per frame, so tiles that a gesture shows only
 * for an instant must be waited for at a stop.
 */
export function fillStops(gesture: Gesture): readonly number[] {
  if (gesture === 'zoom') {
    // Evenly spaced in levels, on the way in; the way out retraces it.
    return Array.from({ length: 31 }, (_, i) => Math.acos(1 - (2 * i) / 30) / (2 * Math.PI));
  }
  // A multiple of 8 puts stops on the loop's extremes, at odd eighths
  // (vertical) and quarters (horizontal), where the outermost tiles show.
  const stops = gesture === 'pan-slow' ? 6 : 16;
  return Array.from({ length: stops + 1 }, (_, i) => i / stops);
}
