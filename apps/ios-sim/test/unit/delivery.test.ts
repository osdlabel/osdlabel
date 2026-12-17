// The lost-input check reads the page's recording; it is pure, so it is
// checked here with no simulator.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { gestureDelivery, type DeliveryEvent } from '../../src/delivery.ts';

const ev = (type: string, t: number, id: number, trusted = true): DeliveryEvent => ({
  type,
  t,
  id,
  trusted,
});

describe('gestureDelivery', () => {
  it('is complete when every expected press ended', () => {
    const d = gestureDelivery(
      [
        ev('pointerdown', 10, 1),
        ev('pointermove', 20, 1),
        ev('pointerdown', 30, 2),
        ev('pointerup', 40, 1),
        ev('pointerup', 40, 2),
      ],
      0,
      2,
    );
    assert.deepEqual(d, {
      pressed: 2,
      open: [],
      complete: true,
      seen: ['pointerdown:1', 'pointerdown:2', 'pointerup:1', 'pointerup:2'],
    });
  });

  it('counts a pointercancel as an end', () => {
    const d = gestureDelivery([ev('pointerdown', 10, 1), ev('pointercancel', 20, 1)], 0, 1);
    assert.equal(d.complete, true);
  });

  it('flags the hosted-runner loss: a press, some moves, then nothing', () => {
    // Run 47345292314, Solid I13, as recorded (ids shortened).
    const d = gestureDelivery(
      [
        ev('pointerdown', 17262, 29),
        ev('pointerdown', 17292, 29, false),
        ev('pointermove', 17395, 29),
        ev('pointermove', 17712, 29),
        ev('pointermove', 21431, 29, false),
      ],
      17000,
      2,
    );
    assert.deepEqual(d, { pressed: 1, open: [29], complete: false, seen: ['pointerdown:29'] });
  });

  it('is incomplete when a press never arrived', () => {
    const d = gestureDelivery([ev('pointerdown', 10, 1), ev('pointerup', 20, 1)], 0, 2);
    assert.equal(d.complete, false);
    assert.equal(d.pressed, 1);
  });

  it('ignores events before the gesture and untrusted ones', () => {
    const d = gestureDelivery(
      [
        ev('pointerdown', 5, 7), // an earlier gesture's press, never ended in the record
        ev('pointerdown', 10, 1, false), // the overlay's synthetic copy
        ev('pointerdown', 12, 1),
        ev('pointerup', 14, 1, false),
        ev('pointerup', 15, 1),
      ],
      10,
      1,
    );
    assert.deepEqual(d, {
      pressed: 1,
      open: [],
      complete: true,
      seen: ['pointerdown:1', 'pointerup:1'],
    });
  });
});
