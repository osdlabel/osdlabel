// I15 · Long-press vertex editing and an add-vertex tap, by finger (the Pencil repeat is out of scope).
import { check, defined, equal, near } from '../../src/expect.ts';
import { sleep } from '../../src/log.ts';
import type { AppPage, StoredAnnotation } from '../../src/page.ts';
import type { Scenario } from '../../src/scenario.ts';
import type { Point } from '../../src/touch.ts';
import { openGeneral } from './common.ts';

interface PolyGeometry {
  readonly type: 'polygon' | 'polyline';
  readonly points: readonly Point[];
}

async function polygons(page: AppPage): Promise<(StoredAnnotation & { geometry: PolyGeometry })[]> {
  return (await page.exportJson()).filter(
    (a): a is StoredAnnotation & { geometry: PolyGeometry } =>
      (a.geometry.type as string) === 'polygon' || a.geometry.type === 'polyline',
  );
}

export const I15: Scenario = {
  id: 'I15',
  title: 'Long-press vertex editing and an add-vertex tap (finger)',
  apps: 'solid',
  run: async ({ page, shot, note }) => {
    await openGeneral(page);
    await page.chooseTool('tool-polyline');
    const v = [
      await page.inImage(0.3, 0.25),
      await page.inImage(0.7, 0.3),
      await page.inImage(0.45, 0.8),
    ];
    for (const p of v) {
      await page.tapAt(p);
      await sleep(400);
    }
    await page.tapAt({ x: v[0]!.x + 2, y: v[0]!.y + 2 });
    await sleep(600);
    const drawn = await polygons(page);
    equal(
      drawn.map((d) => [d.geometry.type, d.geometry.points.length]),
      [['polygon', 3]],
      'three taps and the first vertex close a triangle',
    );

    await page.chooseTool('tool-select');
    const inside = {
      x: (v[0]!.x + v[1]!.x + v[2]!.x) / 3,
      y: (v[0]!.y + v[1]!.y + v[2]!.y) / 3 + 15,
    };
    await page.longPress(inside, 1000);
    await sleep(500);
    const controls = await page.activeControls();
    note('controls', Object.keys(controls));
    check(
      ['p0', 'p1', 'p2', 'ins0'].every((k) => k in controls),
      'vertex and add-vertex handles appear after a finger long-press',
      Object.keys(controls),
    );
    const export1 = defined((await polygons(page))[0], 'export 1').geometry.points;
    note('export1', export1);
    shot('vertex-edit');

    // Tap an add-vertex handle without dragging.
    const handle = defined(controls['ins0'], 'ins0 handle');
    await page.tapAt(handle, 80);
    await sleep(700);
    const export2 = defined((await polygons(page))[0], 'export 2').geometry.points;
    note('export2', export2);
    equal(export2.length, 4, 'export 2 has 4 points');
    const added = export2.filter(
      (p) => !export1.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.5),
    );
    equal(added.length, 1, 'exactly one new vertex; the others stay where export 1 has them');
    const n = added[0]!;
    const mids = export1.map((a, i) => {
      const b = export1[(i + 1) % export1.length]!;
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    });
    const nearest = mids.reduce((best, m) =>
      Math.hypot(m.x - n.x, m.y - n.y) < Math.hypot(best.x - n.x, best.y - n.y) ? m : best,
    );
    note('newVertex', { added: n, midpoint: nearest });
    near(
      Math.hypot(nearest.x - n.x, nearest.y - n.y),
      0,
      1,
      'the tap adds the vertex at an edge midpoint',
    );
  },
};
