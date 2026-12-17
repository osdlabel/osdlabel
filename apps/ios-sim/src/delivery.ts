// Did a native gesture reach the page whole? Read from the page's own
// capture-phase recording (see instrumentPage in page.ts), which sees every
// trusted pointer event before any library listener can, so nothing the
// library does can make a delivered touch look lost.
//
// Why it exists: on the hosted runner (run 47345292314, Solid I13) the page
// got a drag's press and its first moves, then nothing at all: no further
// move, no second finger, no pointerup, no pointercancel. The rectangle sat
// mid-drag and was never committed, and the next scenario's first tap was
// swallowed. Stretching the same gesture 6x, or stalling the page's main
// thread for 9 s inside it, delivered everything locally, so the input was
// lost before it reached Safari; the library had nothing to respond to.

/** The fields of a recorded event this check reads. */
export interface DeliveryEvent {
  readonly type: string;
  /** The event's timeStamp (page time, ms). */
  readonly t: number;
  readonly trusted: boolean;
  readonly id?: number;
}

export interface GestureDelivery {
  /** Distinct pointers the page saw pressed (trusted pointerdowns) since the start. */
  readonly pressed: number;
  /** Pointer ids pressed and never ended by a trusted pointerup or pointercancel. */
  readonly open: readonly number[];
  /** Every press arrived and every one of them ended. */
  readonly complete: boolean;
  /** The trusted presses and ends since the start, as "type:id", for the log. */
  readonly seen: readonly string[];
}

/**
 * What the page received of a gesture that started at page time `since` and
 * pressed `expectedPresses` fingers inside the page.
 */
export function gestureDelivery(
  events: readonly DeliveryEvent[],
  since: number,
  expectedPresses: number,
): GestureDelivery {
  const pressed = new Set<number>();
  const open = new Set<number>();
  const seen: string[] = [];
  for (const e of events) {
    if (!e.trusted || e.t < since || e.id === undefined) continue;
    if (e.type === 'pointerdown' || e.type === 'pointerup' || e.type === 'pointercancel') {
      seen.push(`${e.type}:${e.id}`);
    }
    if (e.type === 'pointerdown') {
      pressed.add(e.id);
      open.add(e.id);
    } else if (e.type === 'pointerup' || e.type === 'pointercancel') {
      open.delete(e.id);
    }
  }
  return {
    pressed: pressed.size,
    open: [...open],
    complete: pressed.size >= expectedPresses && open.size === 0,
    seen,
  };
}
