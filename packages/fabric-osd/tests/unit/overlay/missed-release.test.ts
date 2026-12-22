import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  FabricOverlay,
  type OverlayMode,
  type PointerCancelCallback,
} from '../../../src/overlay/fabric-overlay.js';
import {
  POINTER_CANCEL,
  POINTER_DOWN,
  POINTER_MOVE,
  POINTER_OUT,
  POINTER_UP,
} from '../../../src/overlay/constants.js';

/**
 * OSD's `releaseHandler` fires only when its contact count returns to zero,
 * and never for a `pointercancel`, so a lift while a second finger rests, a
 * second finger landing mid-stroke, and a cancel all left a Fabric gesture —
 * and a brush stroke — open with no release. `preProcessEventHandler` now
 * forwards the release itself in those cases (`second-pointer.test.ts` and
 * `pointer-cancel.test.ts` cover the lift and the cancel in annotation mode).
 *
 * Exercises the real `_createMouseTracker` handlers: the overlay is built
 * from its prototype with only the fields those handlers read, and
 * OpenSeadragon's `MouseTracker` is mocked to hand back the options object so
 * the handlers can be invoked directly. This is the test the mock-only
 * `input-routing` suite is not.
 */

// jsdom has MouseEvent but no PointerEvent; `_forwardToFabric` constructs one.
class FakePointerEvent extends MouseEvent {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly isPrimary: boolean;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
    this.pointerType = init.pointerType ?? '';
    this.isPrimary = init.isPrimary ?? false;
  }
}
vi.stubGlobal('PointerEvent', FakePointerEvent);

interface ProcessInfo {
  eventType: string;
  originalEvent: PointerEvent;
  stopPropagation: boolean;
  preventDefault: boolean;
  preventGesture: boolean;
}
interface CapturedTracker {
  preProcessEventHandler: (info: ProcessInfo) => void;
  pressHandler: (event: { originalEvent: PointerEvent }) => void;
  moveHandler: (event: { originalEvent: PointerEvent }) => void;
  releaseHandler: (event: { originalEvent: PointerEvent }) => void;
  leaveHandler: (event: { originalEvent: PointerEvent }) => void;
}
/** What OSD hands `preProcessEventHandler`, with its defaults. */
function info(eventType: string, originalEvent: PointerEvent): ProcessInfo {
  return {
    eventType,
    originalEvent,
    stopPropagation: false,
    preventDefault: false,
    preventGesture: false,
  };
}
let captured: CapturedTracker | undefined;
/** Contacts OSD still counts for the pointer type at pre-process time. */
let contacts = 1;

vi.mock('openseadragon', () => ({
  default: {
    MouseTracker: class {
      clickTimeThreshold = 300;
      clickDistThreshold = 20;
      constructor(options: CapturedTracker) {
        captured = options;
      }
      setTracking = vi.fn();
      destroy = vi.fn();
      getActivePointersListByType = () => ({ contacts });
    },
  },
}));

function event(type: string, pointerId: number, extra: Partial<PointerEvent> = {}): PointerEvent {
  return {
    type,
    pointerId,
    pointerType: 'touch',
    isPrimary: pointerId === 1,
    clientX: 10,
    clientY: 10,
    screenX: 10,
    screenY: 10,
    button: 0,
    buttons: type === POINTER_UP || type === POINTER_CANCEL ? 0 : 1,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    timeStamp: 1000,
    ...extra,
  } as PointerEvent;
}

function overlayInMode(mode: OverlayMode) {
  // The DOM as the overlay builds it: Fabric's upper canvas inside Fabric's
  // container (the tracker's element) inside the viewer canvas. Everything
  // the overlay dispatches is recorded from the parent in the capture phase,
  // which sees a non-bubbling press too; `target` says where each landed.
  const parent = Object.assign(document.createElement('div'), { focus: vi.fn() });
  const container = document.createElement('div');
  const upperCanvas = document.createElement('div');
  parent.appendChild(container);
  container.appendChild(upperCanvas);
  const dispatched: PointerEvent[] = [];
  for (const type of [POINTER_DOWN, POINTER_MOVE, POINTER_UP]) {
    parent.addEventListener(type, (e) => dispatched.push(e as PointerEvent), true);
  }
  const o = Object.create(FabricOverlay.prototype) as FabricOverlay;
  const fields = o as unknown as Record<string, unknown>;
  fields['_mode'] = mode;
  fields['_forwarding'] = false;
  fields['_pendingPress'] = null;
  fields['_heldPointers'] = new Set();
  fields['_handledReleases'] = new WeakSet();
  fields['_pointerCancelSubscribers'] = new Set();
  fields['_transformPoints'] = null;
  fields['_lastClick'] = null;
  fields['_panPointer'] = null;
  fields['_pressSeq'] = 0;
  fields['_pressSeqByEvent'] = new Map();
  fields['_doubleClickSubscribers'] = new Set();
  fields['_fabricContainer'] = container;
  // A cancel ends Fabric's gesture with `selection` off, then repaints.
  fields['_fabricCanvas'] = {
    upperCanvasEl: upperCanvas,
    selection: false,
    requestRenderAll: () => {},
  };
  fields['_viewer'] = { setMouseNavEnabled: vi.fn(), canvas: parent };
  const tracker = (o as unknown as { _createMouseTracker(): unknown })._createMouseTracker();
  fields['_overlayTracker'] = tracker;
  const pending = () => fields['_pendingPress'] as { pointerId: number } | null;
  return { o, dispatched, tracker: captured!, parent, container, upperCanvas, pending };
}

/** A forwarded press, as OSD delivers it: pre-process, then pressHandler. */
function press(t: CapturedTracker, e: PointerEvent): void {
  t.preProcessEventHandler(info(POINTER_DOWN, e));
  t.pressHandler({ originalEvent: e });
}

describe('releases OSD never reports', () => {
  beforeEach(() => {
    captured = undefined;
    contacts = 1;
  });

  it('forwards a release when the pressing finger lifts while another rests', () => {
    const { dispatched, tracker } = overlayInMode('paint');
    press(tracker, event(POINTER_DOWN, 1));
    expect(dispatched.map((e) => e.type)).toEqual([POINTER_DOWN]);

    // Finger 2 is down too; OSD's count stays at one after finger 1 lifts, so
    // its releaseHandler never fires for this lift.
    contacts = 2;
    tracker.preProcessEventHandler(info(POINTER_UP, event(POINTER_UP, 1)));

    expect(dispatched.map((e) => e.type)).toEqual([POINTER_DOWN, POINTER_UP]);
    expect(dispatched[1]!.pointerId).toBe(1);
    expect(dispatched[1]!.isPrimary).toBe(true);
    expect(dispatched[1]!.buttons).toBe(0);
  });

  it('forwards a release for a cancelled pointer, which OSD drops silently', () => {
    const { dispatched, tracker } = overlayInMode('annotation');
    press(tracker, event(POINTER_DOWN, 1));
    tracker.preProcessEventHandler(info(POINTER_CANCEL, event(POINTER_CANCEL, 1)));
    expect(dispatched.map((e) => e.type)).toEqual([POINTER_DOWN, POINTER_UP]);
    expect(dispatched[1]!.pointerId).toBe(1);
  });

  it('does not double the ordinary last-contact release', () => {
    const { dispatched, tracker } = overlayInMode('paint');
    press(tracker, event(POINTER_DOWN, 1));
    // The only contact lifts. Pre-process ends the gesture for the pointer
    // that pressed, whatever OSD counts, and marks the event handled, so
    // OSD's own report of it to releaseHandler forwards nothing more.
    const up = event(POINTER_UP, 1);
    tracker.preProcessEventHandler(info(POINTER_UP, up));
    tracker.releaseHandler({ originalEvent: up });
    expect(dispatched.map((e) => e.type)).toEqual([POINTER_DOWN, POINTER_UP]);
  });

  it('ends the stroke when a second finger lands in paint mode, with the first pointer’s id', () => {
    const { dispatched, tracker } = overlayInMode('paint');
    press(tracker, event(POINTER_DOWN, 1));
    // OSD will not report this press (two contacts) nor finger 1's release
    // while finger 2 rests; the stroke would paint on along the pinch.
    tracker.preProcessEventHandler(
      info(POINTER_DOWN, event(POINTER_DOWN, 2, { isPrimary: false })),
    );
    expect(dispatched.map((e) => e.type)).toEqual([POINTER_DOWN, POINTER_UP]);
    // Carrying finger 1's identity: Fabric acts only on the primary pointer.
    expect(dispatched[1]!.pointerId).toBe(1);
    expect(dispatched[1]!.isPrimary).toBe(true);
  });

  it('leaves a second contact alone for vector tools, whose behaviour predates this', () => {
    const { dispatched, tracker } = overlayInMode('annotation');
    press(tracker, event(POINTER_DOWN, 1));
    tracker.preProcessEventHandler(
      info(POINTER_DOWN, event(POINTER_DOWN, 2, { isPrimary: false })),
    );
    expect(dispatched.map((e) => e.type)).toEqual([POINTER_DOWN]);
  });

  it('never pairs a forwarded release into a double click', () => {
    const { o, dispatched, tracker } = overlayInMode('paint');
    const onDouble = vi.fn();
    o.onDoubleClick(onDouble);
    press(tracker, event(POINTER_DOWN, 1));
    tracker.preProcessEventHandler(info(POINTER_CANCEL, event(POINTER_CANCEL, 1)));
    // A quick, clean tap right after must not read as the second half.
    const down2 = event(POINTER_DOWN, 1, { timeStamp: 1100 });
    const up2 = event(POINTER_UP, 1, { timeStamp: 1150 });
    press(tracker, down2);
    tracker.preProcessEventHandler(info(POINTER_UP, up2));
    tracker.releaseHandler({ originalEvent: up2 });
    expect(onDouble).not.toHaveBeenCalled();
    expect(dispatched.map((e) => e.type)).toEqual([
      POINTER_DOWN,
      POINTER_UP,
      POINTER_DOWN,
      POINTER_UP,
    ]);
  });

  it('dispatches a forwarded release above the tracker element', () => {
    // From `preProcessEventHandler` the real event has not yet reached OSD's
    // bookkeeping, so a copy that bubbled through the tracker's element would
    // remove a live contact; the second finger was then a fresh press.
    const { dispatched, tracker, parent, container } = overlayInMode('paint');
    const throughContainer: Event[] = [];
    container.addEventListener(POINTER_UP, (e) => throughContainer.push(e));
    press(tracker, event(POINTER_DOWN, 1));
    tracker.preProcessEventHandler(
      info(POINTER_DOWN, event(POINTER_DOWN, 2, { isPrimary: false })),
    );

    expect(dispatched.map((e) => e.type)).toEqual([POINTER_DOWN, POINTER_UP]);
    expect(dispatched[1]!.target).toBe(parent);
    expect(throughContainer).toHaveLength(0);
  });

  it('reports the primary button on a release revealed by another event', () => {
    // Fabric drops a `pointerup` with any other `button`; a cancel need not
    // carry 0, and the move that ends a chord carries the button still held.
    const { dispatched, tracker } = overlayInMode('paint');
    press(tracker, event(POINTER_DOWN, 1));
    tracker.preProcessEventHandler(info(POINTER_CANCEL, event(POINTER_CANCEL, 1, { button: 2 })));
    expect(dispatched[1]!.type).toBe(POINTER_UP);
    expect(dispatched[1]!.button).toBe(0);
  });

  it('swallows a contact of another pointer type while a press is held', () => {
    // OSD keeps one contact list per type, so a palm resting beside a pen is
    // a fresh first press to it: it would forward a primary `pointerdown`
    // that Fabric acts on, and then the palm's release. Neither may reach
    // Fabric, and the pen's own release must still arrive as usual.
    const { dispatched, tracker, pending } = overlayInMode('paint');
    const pen = (type: string, extra: Partial<PointerEvent> = {}) =>
      event(type, 5, { pointerType: 'pen', isPrimary: true, ...extra });
    const palm = (type: string) =>
      event(type, 7, {
        pointerType: 'touch',
        isPrimary: true,
        buttons: type === POINTER_UP ? 0 : 1,
      });
    press(tracker, pen(POINTER_DOWN));

    const palmDown = info(POINTER_DOWN, palm(POINTER_DOWN));
    tracker.preProcessEventHandler(palmDown);
    expect(palmDown.preventGesture).toBe(true);
    expect(palmDown.stopPropagation).toBe(true);
    tracker.pressHandler({ originalEvent: palm(POINTER_DOWN) });

    const palmMove = info(POINTER_MOVE, palm(POINTER_MOVE));
    tracker.preProcessEventHandler(palmMove);
    expect(palmMove.preventGesture).toBe(true);
    // OSD's move handler is not silenced by `preventGesture`.
    tracker.moveHandler({ originalEvent: palm(POINTER_MOVE) });

    const palmUp = info(POINTER_UP, palm(POINTER_UP));
    tracker.preProcessEventHandler(palmUp);
    expect(palmUp.preventGesture).toBe(true);
    expect(pending()?.pointerId).toBe(5);

    const penUp = pen(POINTER_UP, { buttons: 0 });
    tracker.preProcessEventHandler(info(POINTER_UP, penUp));
    tracker.releaseHandler({ originalEvent: penUp });

    expect(dispatched.map((e) => [e.type, e.pointerId])).toEqual([
      [POINTER_DOWN, 5],
      [POINTER_UP, 5],
    ]);
    expect(pending()).toBeNull();
  });

  it('ends a press whose primary button released inside a chord', () => {
    // Left down, right down, left up, right up: the left release is a move
    // with the primary bit clear, and the final `pointerup` names the right
    // button, which OSD ignores, so no release would ever be reported.
    const { dispatched, tracker, pending } = overlayInMode('paint');
    const mouse = (type: string, buttons: number, button = 0) =>
      event(type, 1, { pointerType: 'mouse', buttons, button });
    press(tracker, mouse(POINTER_DOWN, 1));
    tracker.preProcessEventHandler(info(POINTER_MOVE, mouse(POINTER_MOVE, 3)));
    expect(dispatched.map((e) => e.type)).toEqual([POINTER_DOWN]);

    tracker.preProcessEventHandler(info(POINTER_MOVE, mouse(POINTER_MOVE, 2)));
    expect(dispatched.map((e) => e.type)).toEqual([POINTER_DOWN, POINTER_UP]);
    expect(dispatched[1]!.button).toBe(0);
    expect(pending()).toBeNull();

    tracker.preProcessEventHandler(info(POINTER_UP, mouse(POINTER_UP, 0, 2)));
    expect(dispatched.map((e) => e.type)).toEqual([POINTER_DOWN, POINTER_UP]);
  });

  it('leaves a touch move with the primary bit clear alone', () => {
    // A touch contact reports `buttons: 1` for its whole life in every
    // current engine; the chord rule is for devices that have buttons.
    const { dispatched, tracker } = overlayInMode('paint');
    press(tracker, event(POINTER_DOWN, 1));
    tracker.preProcessEventHandler(info(POINTER_MOVE, event(POINTER_MOVE, 1, { buttons: 0 })));
    expect(dispatched.map((e) => e.type)).toEqual([POINTER_DOWN]);
  });

  it("does not consume the pending press on another pointer's release", () => {
    const { tracker, pending } = overlayInMode('annotation');
    press(tracker, event(POINTER_DOWN, 1));
    tracker.releaseHandler({ originalEvent: event(POINTER_UP, 2, { isPrimary: false }) });
    expect(pending()?.pointerId).toBe(1);
    tracker.releaseHandler({ originalEvent: event(POINTER_UP, 1) });
    expect(pending()).toBeNull();
  });

  it('tells cancel subscribers of the release it forwards for a cancel, and of no other', () => {
    // Fabric has no `pointercancel`, so a cancel reaches Fabric, and a tool's
    // `onPointerUp`, as an ordinary release. The cancel subscribers (the
    // hooks route them to the tool's `onPointerCancel`) are how the brush
    // discards a palm the platform rejected rather than commit the dot it
    // left, so they must hear of it before that release. Every other lost
    // release the overlay forwards is a real lift, of which they hear nothing.
    const cancel = overlayInMode('paint');
    /** What the overlay had dispatched when each cancel was reported. */
    const dispatchedAtCancel: string[][] = [];
    const onCancel = vi.fn<PointerCancelCallback>(() => {
      dispatchedAtCancel.push(cancel.dispatched.map((e) => e.type));
    });
    cancel.o.onPointerCancel(onCancel);
    press(cancel.tracker, event(POINTER_DOWN, 1));
    cancel.tracker.preProcessEventHandler(info(POINTER_CANCEL, event(POINTER_CANCEL, 1)));
    expect(cancel.dispatched.map((e) => e.type)).toEqual([POINTER_DOWN, POINTER_UP]);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onCancel.mock.calls[0]![1]).toBe(cancel.o.pressSeqOf(cancel.dispatched[0]!));
    expect(dispatchedAtCancel).toEqual([[POINTER_DOWN]]);

    const secondFinger = overlayInMode('paint');
    const notCancelledBySecondFinger = vi.fn<PointerCancelCallback>();
    secondFinger.o.onPointerCancel(notCancelledBySecondFinger);
    press(secondFinger.tracker, event(POINTER_DOWN, 1));
    secondFinger.tracker.preProcessEventHandler(
      info(POINTER_DOWN, event(POINTER_DOWN, 2, { isPrimary: false })),
    );
    expect(secondFinger.dispatched.map((e) => e.type)).toEqual([POINTER_DOWN, POINTER_UP]);
    expect(notCancelledBySecondFinger).not.toHaveBeenCalled();

    const ordinary = overlayInMode('paint');
    const notCancelledByLift = vi.fn<PointerCancelCallback>();
    ordinary.o.onPointerCancel(notCancelledByLift);
    const up = event(POINTER_UP, 1);
    press(ordinary.tracker, event(POINTER_DOWN, 1));
    ordinary.tracker.preProcessEventHandler(info(POINTER_UP, up));
    ordinary.tracker.releaseHandler({ originalEvent: up });
    expect(ordinary.dispatched.map((e) => e.type)).toEqual([POINTER_DOWN, POINTER_UP]);
    expect(notCancelledByLift).not.toHaveBeenCalled();
  });

  // A touch never wins over a pen or a mouse. On an iPad the hand often lands
  // before the pencil and is cancelled a moment later; a finger left on a
  // touchscreen beside the mouse is not cancelled at all. Holding the pen or
  // mouse swallowed its whole stroke; the touch is the hand at rest.
  it.each(['pen', 'mouse'] as const)(
    'lets a %s through while a touch press is in progress, discarding the touch',
    (pointerType) => {
      const { o, dispatched, tracker, pending } = overlayInMode('paint');
      /** What the overlay had dispatched when each cancel was reported. */
      const dispatchedAtCancel: number[] = [];
      const onCancel = vi.fn<PointerCancelCallback>(() => {
        dispatchedAtCancel.push(dispatched.length);
      });
      o.onPointerCancel(onCancel);
      const palm = (type: string) =>
        event(type, 7, {
          pointerType: 'touch',
          isPrimary: true,
          buttons: type === POINTER_DOWN || type === POINTER_MOVE ? 1 : 0,
        });
      const other = (type: string) =>
        event(type, 5, { pointerType, isPrimary: true, buttons: type === POINTER_UP ? 0 : 1 });
      press(tracker, palm(POINTER_DOWN));

      const otherDown = info(POINTER_DOWN, other(POINTER_DOWN));
      tracker.preProcessEventHandler(otherDown);
      expect(otherDown.preventGesture).toBe(false);
      tracker.pressHandler({ originalEvent: other(POINTER_DOWN) });
      expect(dispatched.map((e) => [e.type, e.pointerId, e.pointerType])).toEqual([
        [POINTER_DOWN, 7, 'touch'],
        [POINTER_UP, 7, 'touch'],
        [POINTER_DOWN, 5, pointerType],
      ]);
      // The touch's press is cancelled, before the release that ends it, with
      // the event that revealed it: the new pointer's press, so the press it
      // took away is named by its sequence.
      expect(onCancel).toHaveBeenCalledTimes(1);
      const [revealedBy, pressSeq] = onCancel.mock.calls[0]!;
      expect(revealedBy).toBe(otherDown.originalEvent);
      expect(pressSeq).toBe(o.pressSeqOf(dispatched[0]!));
      expect(dispatchedAtCancel).toEqual([1]);
      expect(pending()?.pointerId).toBe(5);

      // The rest of the touch is swallowed; its cancel forwards nothing.
      const palmMove = info(POINTER_MOVE, palm(POINTER_MOVE));
      tracker.preProcessEventHandler(palmMove);
      expect(palmMove.preventGesture).toBe(true);
      const palmCancel = info(POINTER_CANCEL, palm(POINTER_CANCEL));
      tracker.preProcessEventHandler(palmCancel);
      expect(palmCancel.preventGesture).toBe(true);
      expect(dispatched).toHaveLength(3);

      // Its own release is an ordinary lift.
      const otherUp = other(POINTER_UP);
      tracker.preProcessEventHandler(info(POINTER_UP, otherUp));
      tracker.releaseHandler({ originalEvent: otherUp });
      expect(dispatched.map((e) => [e.type, e.pointerId])).toEqual([
        [POINTER_DOWN, 7],
        [POINTER_UP, 7],
        [POINTER_DOWN, 5],
        [POINTER_UP, 5],
      ]);
      // Neither the touch's own cancel nor the new press's lift is another.
      expect(onCancel).toHaveBeenCalledTimes(1);
    },
  );
});

describe('the pointer leaving the viewer (#239)', () => {
  const leave = event('pointerleave', 1, { pointerType: 'mouse', buttons: 0 });

  it('reaches Fabric as its own pointerout in paint mode, and goes no further', () => {
    const { tracker, upperCanvas, container } = overlayInMode('paint');
    const received = vi.fn<(e: Event) => void>();
    const bubbled = vi.fn();
    upperCanvas.addEventListener(POINTER_OUT, received);
    container.addEventListener(POINTER_OUT, bubbled);
    tracker.leaveHandler({ originalEvent: leave });
    expect(received).toHaveBeenCalledTimes(1);
    expect((received.mock.calls[0]![0] as PointerEvent).pointerId).toBe(1);
    expect(bubbled).not.toHaveBeenCalled();
  });

  it.each(['navigation', 'annotation', 'customControl'] as const)(
    'is kept from it in %s mode',
    (mode) => {
      const { tracker, upperCanvas } = overlayInMode(mode);
      const received = vi.fn();
      upperCanvas.addEventListener(POINTER_OUT, received);
      tracker.leaveHandler({ originalEvent: leave });
      expect(received).not.toHaveBeenCalled();
    },
  );
});
