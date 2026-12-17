// "Masks" and "Brush painting and palm" (finger parts) of the iPad scenarios.
import { check, defined, equal } from '../../src/expect.ts';
import { sleep } from '../../src/log.ts';
import type { Scenario } from '../../src/scenario.ts';
import { stroke } from './common.ts';

/** I5 · Single mask context, with buttons only. */
export const I5: Scenario = {
  id: 'I5',
  title: 'Single mask context, with buttons only',
  apps: 'both',
  run: async ({ page, shot }) => {
    await page.open();
    await page.selectContext('Single mask');
    await page.chooseTool('tool-segmentationBrush');

    // Paint; look at New mask.
    await stroke(page, [await page.inImage(0.2, 0.3), await page.inImage(0.5, 0.3)]);
    await page.waitFor(
      () => page.masks(),
      (m) => m.length === 1,
      { what: 'one mask' },
    );
    const brush1 = await page.tool('tool-segmentationBrush');
    equal(brush1.text, 'Brush 1/1', 'toolbar count after the first stroke');
    const nm = await page.newMask();
    check(nm.present && nm.disabled, 'New mask greyed at the limit', nm);
    const first = defined((await page.masks())[0], 'mask');
    shot('after-stroke-1');

    // Select, tap the mask (away from its badge and label), tap empty image.
    await page.chooseTool('tool-select');
    await page.tapAt(await page.inImage(0.23, 0.3));
    await sleep(400);
    await page.tapAt(await page.inImage(0.7, 0.75));
    await sleep(400);
    const disabled = await page.tool('tool-segmentationBrush');
    check(disabled.disabled, 'with nothing selected Brush is disabled', disabled);

    // Tap the mask: Brush enabled; paint again, joining it.
    await page.tapAt(await page.inImage(0.23, 0.3));
    await sleep(400);
    const enabled = await page.tool('tool-segmentationBrush');
    check(!enabled.disabled, 'with the mask selected Brush is enabled', enabled);
    await page.chooseTool('tool-segmentationBrush');
    await stroke(page, [await page.inImage(0.3, 0.5), await page.inImage(0.55, 0.5)]);
    const after = await page.waitFor(
      () => page.masks(),
      (m) => m.length === 1 && (m[0]?.geometry.pixelCount ?? 0) > (first.geometry.pixelCount ?? 0),
      { what: 'stroke 2 to join the mask' },
    );
    equal(after.length, 1, 'still one mask after stroke 2');
    equal(after[0]?.id, first.id, 'stroke 2 joined the same mask');

    // Portrait: 0/1, then 1/1.
    await page.tapTestId('filmstrip-item-portrait', { settleMs: 1500 });
    await page.waitFor(
      () => page.tool('tool-segmentationBrush'),
      (t) => t.text === 'Brush 0/1',
      { what: 'Portrait to read Brush 0/1' },
    );
    check(true, 'Portrait reads "Brush 0/1"');
    await page.chooseTool('tool-segmentationBrush');
    await stroke(page, [await page.inImage(0.3, 0.3), await page.inImage(0.6, 0.35)]);
    await page.waitFor(
      () => page.tool('tool-segmentationBrush'),
      (t) => t.text === 'Brush 1/1',
      { what: 'Portrait to read Brush 1/1' },
    );
    check(true, 'Portrait then reads "Brush 1/1"');
    const all = await page.masks();
    equal(all.map((m) => m.imageId).sort(), ['landscape', 'portrait'], 'one mask per image');
  },
};
