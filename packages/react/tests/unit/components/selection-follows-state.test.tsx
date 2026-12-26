import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AnnotationId } from '@osdlabel/annotation';
import {
  canvas,
  click,
  clickEmpty,
  clickObject,
  context,
  fire,
  image1,
  marked,
  mountCell,
  otherContext,
  polygon,
  press,
  rect,
  run,
  runInBatch,
  selected,
  selectionWrites,
  settled,
  stored,
  stroke,
  unmountCell,
  type Actions,
} from './selection-harness.js';

/**
 * One source of truth: while the select tool is active, the canvas marks the
 * annotation `selectedAnnotationId` names, whoever changed it, and only what the
 * user does on the canvas is written back. Before, a mark could outlive a change
 * of the state, and Delete went by the mark.
 *
 * The same file runs for both bindings; `selection-harness` is what differs.
 */
vi.mock('openseadragon', async () => (await import('./stub-viewer.js')).mockOpenSeadragon());
vi.mock('@osdlabel/osd-helper', async () => ({
  ...(await vi.importActual<typeof import('@osdlabel/osd-helper')>('@osdlabel/osd-helper')),
  // The stub viewer has no drawer to correct; `prepareViewer` has its own tests.
  prepareViewer: vi.fn(),
  openImage: vi.fn(),
}));

const [r1, r2, r3] = ['r1', 'r2', 'r3'] as [AnnotationId, AnnotationId, AnnotationId];
const three = () => [rect('r1', 100), rect('r2', 200), rect('r3', 500)];
const ids = () => stored().map((a) => a.id as string);
const masks = () => stored().filter((a) => a.geometry.type === 'mask');
const originX = (id: string) => {
  const geometry = stored().find((a) => a.id === id)!.geometry;
  return geometry.type === 'rectangle' ? geometry.origin.x : undefined;
};
const change = async (fn: (a: Actions) => void) => {
  run(fn);
  await settled();
};
/** Updates an annotation from the host, which rebuilds the canvas. */
const update = (id: AnnotationId, label = 'x') =>
  change((a) => a.updateAnnotation(id, image1, { label }));
const useTool = (tool: 'select' | 'segmentationBrush' | 'rectangle') =>
  change((a) => a.setActiveTool(tool));
/** Paints a mask and goes back to the select tool, which leaves the mask selected. */
async function paintMask(x: number): Promise<AnnotationId> {
  await useTool('segmentationBrush');
  stroke(x);
  await settled();
  const id = selected()!;
  await useTool('select');
  return id;
}

afterEach(unmountCell);

describe('a selection the host or a key changes while the canvas marks one', () => {
  type Subject = () => Promise<AnnotationId>;
  const subjects: [string, Subject][] = [
    [
      'a click',
      async () => {
        click(120);
        return r1;
      },
    ],
    [
      'the host, and a rebuild',
      async () => {
        await change((a) => a.setSelectedAnnotation(r1));
        await update(r1);
        return r1;
      },
    ],
    ['the brush', () => paintMask(300)],
  ];
  const changes: [string, AnnotationId | null, (id: AnnotationId) => void][] = [
    ['the host selects another', r2, () => run((a) => a.setSelectedAnnotation(r2))],
    ['the host selects none', null, () => run((a) => a.setSelectedAnnotation(null))],
    ['Escape', null, () => press('Escape')],
    ['the host deletes it', null, (id) => run((a) => a.deleteAnnotation(id, image1))],
    [
      'a load without it',
      null,
      (id) =>
        run((a) =>
          a.loadAnnotations({
            [image1]: Object.fromEntries(
              stored()
                .filter((s) => s.id !== id)
                .map((s) => [s.id, { ...s }]),
            ),
          }),
        ),
    ],
  ];
  const rows = subjects.flatMap(([by, select]) =>
    changes.map(([then, next, apply]) => ({ by, select, then, next, apply })),
  );

  describe.each(rows)('selected by $by, then $then', ({ select, next, apply }) => {
    const setUp = async () => {
      await mountCell(three());
      const id = await select();
      expect(selected()).toBe(id);
      expect(marked()).toEqual([id]);
      apply(id);
      // At once, not only when the canvas has been rebuilt.
      expect(selected()).toBe(next);
      await settled();
      expect(selected()).toBe(next);
      expect(marked()).toEqual(next === null ? [] : [next]);
      return ids();
    };

    it('Delete deletes what the state names, or nothing', async () => {
      const before = await setUp();
      press('Delete');
      await settled();
      expect(ids()).toEqual(before.filter((id) => id !== next));
      expect(selected()).toBeNull();
      expect(marked()).toEqual([]);
    });

    it('a press on empty canvas ends it, and deletes nothing', async () => {
      const before = await setUp();
      clickEmpty();
      await settled();
      expect(selected()).toBeNull();
      expect(marked()).toEqual([]);
      press('Delete');
      expect(ids()).toEqual(before);
    });

    it('the next stroke of the brush makes a new mask', async () => {
      const before = await setUp();
      await useTool('segmentationBrush');
      stroke(320);
      await settled();
      expect(ids()).toHaveLength(before.length + 1);
      expect(ids().slice(0, -1)).toEqual(before);
      expect(selected()).toBe(ids().at(-1));
    });
  });

  it('with nothing changed, the next stroke of the brush refines the mask', async () => {
    await mountCell(three());
    const id = await paintMask(300);
    await update(id);
    await useTool('segmentationBrush');
    stroke(320);
    await settled();
    expect(masks().map((m) => m.id)).toEqual([id]);
  });

  it('after a press on empty canvas, the next stroke makes a new mask', async () => {
    await mountCell(three());
    await paintMask(300);
    clickEmpty();
    await useTool('segmentationBrush');
    stroke(320);
    await settled();
    expect(masks()).toHaveLength(2);
  });

  it('after a drag and a selection elsewhere, Delete leaves the dragged one', async () => {
    await mountCell(three());
    fire('pointerdown', 120);
    fire('pointermove', 125);
    fire('pointermove', 130);
    fire('pointerup', 130);
    await settled();
    expect(originX(r1)).toBe(110);
    expect(marked()).toEqual([r1]);
    await change((a) => a.setSelectedAnnotation(r2));
    press('Delete');
    expect(ids()).toEqual([r1, r3]);
  });

  it.each<[string, AnnotationId | null | 'mask']>([
    ['another mask', 'mask'],
    ['a rectangle', r1],
    ['none', null],
  ])('recolouring a mask does not select it again when the state names %s', async (_name, to) => {
    await mountCell(three());
    const first = await paintMask(300);
    clickEmpty();
    const second = await paintMask(400);
    await change((a) => a.setSelectedAnnotation(first));
    expect(marked()).toEqual([first]);
    const next = to === 'mask' ? second : to;
    await change((a) => a.setSelectedAnnotation(next));
    expect(selected()).toBe(next);
    expect(marked()).toEqual(next === null ? [] : [next]);
  });

  it('a mask the user has hold of is not selected again when it is recoloured', async () => {
    await mountCell(three());
    // Selected, and so in the selected colour already.
    const id = await paintMask(300);
    const object = canvas()
      .getObjects()
      .find((o) => o.id === id)!;
    // jsdom has no pixels to find a mask by.
    Object.assign(object, { perPixelTargetFind: false });
    fire('pointerdown', 300);
    // The mask goes back to its own colour while it is held.
    await change((a) => a.setSelectedAnnotation(r2));
    fire('pointerup', 300);
    await settled();
    expect(selected()).toBe(r2);
    expect(marked()).toEqual([r2]);
  });

  it('a mask the user clicks stays selected while it is recoloured', async () => {
    await mountCell(three());
    const id = await paintMask(300);
    clickEmpty();
    await settled();
    clickObject(id);
    const clicked = canvas().getActiveObject();
    await settled();
    expect(selected()).toBe(id);
    expect(marked()).toEqual([id]);
    expect(canvas().getActiveObject()).not.toBe(clicked);
  });

  describe.each([
    ['one by one', false],
    ['in one batch', true],
  ])('"delete this one and select the next", %s', (_name, isBatch) => {
    const steps = async (...fns: ((a: Actions) => void)[]) => {
      if (isBatch) runInBatch((a) => fns.forEach((fn) => fn(a)));
      else for (const fn of fns) run(fn);
      await settled();
    };
    const without = (id: AnnotationId) => ({
      [image1]: Object.fromEntries(
        stored()
          .filter((s) => s.id !== id)
          .map((s) => [s.id, { ...s }]),
      ),
    });

    it.each<[string, () => Promise<void>]>([
      [
        'select, then delete',
        () =>
          steps(
            (a) => a.setSelectedAnnotation(r2),
            (a) => a.deleteAnnotation(r1, image1),
          ),
      ],
      [
        'delete, then select',
        () =>
          steps(
            (a) => a.deleteAnnotation(r1, image1),
            (a) => a.setSelectedAnnotation(r2),
          ),
      ],
      [
        'load without it, then select',
        () => {
          const doc = without(r1);
          return steps(
            (a) => a.loadAnnotations(doc),
            (a) => a.setSelectedAnnotation(r2),
          );
        },
      ],
    ])('%s', async (_order, go) => {
      await mountCell(three());
      await change((a) => a.setSelectedAnnotation(r1));
      await update(r1);
      expect(marked()).toEqual([r1]);
      await go();
      expect(ids()).toEqual([r2, r3]);
      expect(selected()).toBe(r2);
      expect(marked()).toEqual([r2]);
    });
  });
});

describe('a selection the canvas does not mark', () => {
  it.each<[string, (a: Actions) => void]>([
    [
      'read-only',
      (a) => {
        a.setDisplayedContexts([context, otherContext]);
        a.setActiveContext(otherContext);
      },
    ],
    [
      'hidden',
      (a) => {
        a.setDisplayedContexts([]);
        a.setActiveContext(otherContext);
      },
    ],
  ])('is ended by a press on empty canvas: %s', async (_name, away) => {
    await mountCell(three());
    await change(away);
    await change((a) => a.setSelectedAnnotation(r1));
    expect(selected()).toBe(r1);
    expect(marked()).toEqual([]);
    press('Delete');
    expect(ids()).toHaveLength(3);
    clickEmpty();
    expect(selected()).toBeNull();
  });

  it('is ended by a press before the new objects are there', async () => {
    await mountCell(three());
    // As when a host selects and updates in one go, and the user presses at once.
    run((a) => {
      a.setSelectedAnnotation(r1);
      a.updateAnnotation(r1, image1, { label: 'x' });
    });
    expect(marked()).toEqual([]);
    clickEmpty();
    await settled();
    expect(selected()).toBeNull();
    expect(marked()).toEqual([]);
  });

  it('takes the mark off the annotation selected before', async () => {
    await mountCell(three());
    click(120);
    run((a) => a.setSelectedAnnotation('on-another-image' as AnnotationId));
    expect(marked()).toEqual([]);
    expect(selected()).toBe('on-another-image');
    press('Delete');
    expect(ids()).toHaveLength(3);
  });
});

describe('a multi-selection, which the state does not name', () => {
  const selectTwo = async () => {
    await mountCell(three());
    click(120);
    click(220, 120, { shiftKey: true });
    expect(marked()).toEqual([r1, r2]);
    expect(selected()).toBeNull();
    selectionWrites();
  };

  it('is left alone by a rebuild, and is made of the new objects then', async () => {
    await selectTwo();
    const before = canvas().getActiveObjects();
    await update(r3, 'one');
    await update(r1, 'two');
    expect(marked()).toEqual([r1, r2]);
    expect(canvas().getActiveObjects()[0]).not.toBe(before[0]);
    expect(
      canvas()
        .getActiveObjects()
        .every((o) =>
          canvas()
            .getObjects()
            .includes(o as never),
        ),
    ).toBe(true);
    expect(selectionWrites()).toEqual([]);
    press('Delete');
    await settled();
    expect(ids()).toEqual([r3]);
  });

  it('gives way to an annotation the host selects', async () => {
    await selectTwo();
    run((a) => a.setSelectedAnnotation(r3));
    expect(marked()).toEqual([r3]);
    expect(selectionWrites()).toEqual([]);
    await settled();
    press('Delete');
    expect(ids()).toEqual([r1, r2]);
  });

  it('stays when the host selects none, which changes nothing in the state', async () => {
    await selectTwo();
    await change((a) => a.setSelectedAnnotation(null));
    expect(marked()).toEqual([r1, r2]);
  });

  it('is ended by a press on empty canvas, also while a rebuild has it apart', async () => {
    await selectTwo();
    run((a) => a.updateAnnotation(r3, image1, { label: 'x' }));
    clickEmpty();
    await settled();
    expect(marked()).toEqual([]);
    expect(selected()).toBeNull();
  });

  it('ends when its annotations turn read-only, and Delete leaves them', async () => {
    await selectTwo();
    await change((a) => {
      a.setDisplayedContexts([context, otherContext]);
      a.setActiveContext(otherContext);
    });
    expect(marked()).toEqual([]);
    press('Delete');
    expect(ids()).toHaveLength(3);
  });

  it('goes on as a single selection of the one the user leaves in it', async () => {
    await selectTwo();
    click(220, 120, { shiftKey: true });
    expect(marked()).toEqual([r1]);
    expect(selected()).toBe(r1);
  });

  it('is moved, and stays selected, when the host updates during the drag', async () => {
    await selectTwo();
    fire('pointerdown', 120);
    fire('pointermove', 125);
    run((a) => a.updateAnnotation(r3, image1, { label: 'x' }));
    await settled();
    fire('pointermove', 130);
    fire('pointerup', 130);
    await settled();
    expect([originX(r1), originX(r2)]).toEqual([110, 210]);
    expect(marked()).toEqual([r1, r2]);
  });
});

describe('a change that lands while the user has hold of something', () => {
  it.each<[string, AnnotationId | null, string[]]>([
    ['another annotation', r2, [r2]],
    ['none', null, []],
  ])(
    'the host selects %s during a drag: the drag goes on, then the mark follows',
    async (_name, to, then) => {
      await mountCell(three());
      fire('pointerdown', 120);
      fire('pointermove', 125);
      selectionWrites();
      run((a) => a.setSelectedAnnotation(to));
      expect(marked()).toEqual([r1]);
      fire('pointermove', 130);
      fire('pointerup', 130);
      await settled();
      expect(originX(r1)).toBe(110);
      expect(selected()).toBe(to);
      expect(marked()).toEqual(then);
      expect(selectionWrites()).toEqual([]);
    },
  );

  it('Delete during the drag goes by the state', async () => {
    await mountCell(three());
    fire('pointerdown', 120);
    fire('pointermove', 125);
    run((a) => a.setSelectedAnnotation(r2));
    press('Delete');
    expect(ids()).toEqual([r1, r3]);
    fire('pointerup', 125);
    await settled();
    expect(ids()).toEqual([r1, r3]);
  });

  it('the host selects another and deletes the one that is held', async () => {
    await mountCell(three());
    fire('pointerdown', 120);
    fire('pointermove', 125);
    await change((a) => {
      a.setSelectedAnnotation(r2);
      a.deleteAnnotation(r1, image1);
    });
    fire('pointerup', 125);
    await settled();
    expect(ids()).toEqual([r2, r3]);
    expect(selected()).toBe(r2);
    expect(marked()).toEqual([r2]);
  });

  it('the user drawing a selection box has the last word', async () => {
    await mountCell(three());
    fire('pointerdown', 60, 60);
    fire('pointermove', 150, 150);
    run((a) => a.setSelectedAnnotation(r3));
    expect(marked()).toEqual([]);
    fire('pointermove', 280, 180);
    fire('pointerup', 280, 180);
    await settled();
    expect(marked()).toEqual([r1, r2]);
    expect(selected()).toBeNull();
  });

  it('vertex editing ends when the host selects another annotation', async () => {
    await mountCell([polygon('p1', 100), rect('r2', 300)]);
    const p1 = 'p1' as AnnotationId;
    const isEditing = () =>
      'p0' in
      canvas()
        .getObjects()
        .find((o) => o.id === p1)!.controls;
    fire('pointerdown', 130, 150);
    await settled(60);
    fire('pointerup', 130, 150);
    expect(isEditing()).toBe(true);
    click(180, 180);
    // A rebuild in between does not end it.
    await update(r2);
    expect(isEditing()).toBe(true);
    expect(selected()).toBe(p1);
    await change((a) => a.setSelectedAnnotation(r2));
    expect(isEditing()).toBe(false);
    press('Delete');
    expect(ids()).toEqual([p1]);
    const { geometry } = stored()[0]!;
    expect(geometry.type === 'polygon' && geometry.points).toHaveLength(4);
  });
});

describe('what is written to the state', () => {
  it("nothing, for any change that is not the user's", async () => {
    await mountCell(three());
    await change((a) => a.setSelectedAnnotation(r1));
    await change((a) => a.setSelectedAnnotation(r2));
    await update(r2);
    await update(r1);
    await change((a) => a.setDisplayedContexts([context]));
    await useTool('rectangle');
    await useTool('select');
    await change((a) => a.setSelectedAnnotation(null));
    await change((a) => a.setSelectedAnnotation(r3));
    expect(selectionWrites()).toEqual([]);
    expect(marked()).toEqual([r3]);
  });

  it('once, for each thing the user does', async () => {
    await mountCell(three());
    click(120);
    expect(selectionWrites()).toEqual([r1]);
    click(220);
    expect(selectionWrites()).toEqual([r2]);
    clickEmpty();
    expect(selectionWrites()).toEqual([null]);
    clickEmpty();
    expect(selectionWrites()).toEqual([]);
    await settled();
    expect(selectionWrites()).toEqual([]);
  });

  it('once, when the annotation the canvas marks is deleted by the host', async () => {
    await mountCell(three());
    click(120);
    selectionWrites();
    await change((a) => a.deleteAnnotation(r1, image1));
    expect(selectionWrites()).toEqual([null]);
  });

  it('nothing, by another tool', async () => {
    await mountCell(three());
    click(120);
    selectionWrites();
    await useTool('rectangle');
    expect(selected()).toBe(r1);
    await useTool('select');
    expect(marked()).toEqual([r1]);
    expect(selectionWrites()).toEqual([]);
  });

  it('nothing, by the annotator unmounting', async () => {
    await mountCell(three());
    click(120);
    selectionWrites();
    unmountCell();
    expect(selectionWrites()).toEqual([]);
    expect(selected()).toBe(r1);
  });
});
