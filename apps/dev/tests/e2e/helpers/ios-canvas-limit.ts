import type { Page } from '@playwright/test';

/**
 * Emulates iOS Safari's canvas limit in Chromium, so a spec can catch a canvas
 * that would draw blank on an iPad without running WebKit.
 *
 * iOS refuses a canvas of more than 16,777,216 pixels (4,096²) without an
 * error: the element and its context exist, and every draw is silently
 * dropped. This installs, before any page script runs, a shim that does the
 * same to any canvas whose `width * height` is past the limit **at the time of
 * the call**, so a canvas resized under the limit works again:
 *
 * - 2D drawing into it (`fillRect`, `fill`, `stroke`, `clearRect`,
 *   `fillText`, `strokeText`, `drawImage`, `putImageData`) does nothing;
 *   `getImageData` reads transparent; `toDataURL` gives `"data:,"` and
 *   `toBlob` gives `null`.
 * - Drawing *from* it into another canvas (`drawImage`, or a pattern made by
 *   `createPattern`) draws nothing, and WebGL `texImage2D` / `texSubImage2D`
 *   from it upload nothing.
 * - In the `'null'` variant `getContext('2d')` also returns `null` for it, as
 *   some iOS versions do.
 *
 * `OffscreenCanvas` is not shimmed: no package under `packages/` creates one
 * (checked when this was written; grep before relying on that).
 *
 * Every time a canvas is sized past the limit, or a context is asked of one,
 * the size is recorded, and every suppressed call is counted; read both with
 * {@link canvasLimitReport}.
 *
 * With `totalPixels`, it also emulates WebKit's total canvas memory ("Total
 * canvas memory use exceeds the maximum limit"): a canvas sized while the
 * pixels of every other sized canvas, plus its own, pass the budget is treated
 * as past the limit, until it is resized within it. Pessimistically, nothing
 * is ever collected: a canvas counts until it is resized to nothing
 * (`width = 0`), the one way a page can give its memory back at once.
 */

export type CanvasLimitVariant = 'blank' | 'null';

/** iOS Safari's per-canvas pixel limit: 4,096². */
export const IOS_CANVAS_PIXEL_LIMIT = 16_777_216;

export interface OverLimitCanvas {
  readonly width: number;
  readonly height: number;
  /**
   * What met the over-limit size: a `width`/`height` write, `getContext`, or
   * a write that passed the total budget (`'budget'`).
   */
  readonly via: 'resize' | 'getContext' | 'budget';
}

export interface CanvasLimitReport {
  readonly variant: CanvasLimitVariant;
  /** Each time a canvas was sized past the limit, or a context asked of one. */
  readonly overLimit: readonly OverLimitCanvas[];
  /** Suppressed calls, by name (`putImageData`, `drawImage:from`, …). */
  readonly suppressed: Readonly<Record<string, number>>;
}

interface Shim {
  report(): CanvasLimitReport;
  reset(): void;
}

/** Installs the emulation on every document `page` loads from now on. */
export async function emulateIosCanvasLimit(
  page: Page,
  variant: CanvasLimitVariant,
  options: { readonly limit?: number; readonly totalPixels?: number } = {},
): Promise<void> {
  await page.addInitScript(installShim, {
    variant,
    limit: options.limit ?? IOS_CANVAS_PIXEL_LIMIT,
    // `Infinity` does not survive serialization into the page.
    totalPixels: options.totalPixels ?? -1,
  });
}

/** What the shim has recorded on the page's current document. */
export function canvasLimitReport(page: Page): Promise<CanvasLimitReport> {
  return page.evaluate(() => {
    const shim = (window as unknown as { __iosCanvasLimit?: Shim }).__iosCanvasLimit;
    if (!shim) throw new Error('the iOS canvas-limit emulation is not installed');
    return shim.report();
  });
}

/** Forgets what the shim has recorded so far, so a later read covers one step. */
export function resetCanvasLimitReport(page: Page): Promise<void> {
  return page.evaluate(() => {
    const shim = (window as unknown as { __iosCanvasLimit?: Shim }).__iosCanvasLimit;
    if (!shim) throw new Error('the iOS canvas-limit emulation is not installed');
    shim.reset();
  });
}

/**
 * The shim itself. Serialized into the page by `addInitScript`, so it must not
 * close over anything in this module.
 */
function installShim(args: {
  variant: CanvasLimitVariant;
  limit: number;
  totalPixels: number;
}): void {
  const { variant, limit, totalPixels } = args;
  const overLimit: OverLimitCanvas[] = [];
  const suppressed: Record<string, number> = {};
  const count = (name: string): void => {
    suppressed[name] = (suppressed[name] ?? 0) + 1;
  };
  // Every canvas ever sized, for the total budget; and those it refused.
  const sized = new Set<HTMLCanvasElement>();
  const refused = new WeakSet<HTMLCanvasElement>();
  const isOver = (source: unknown): boolean =>
    source instanceof HTMLCanvasElement &&
    (source.width * source.height > limit || refused.has(source));
  // Recorded once per canvas and size, so a context asked of the same canvas
  // on every frame is one entry.
  let recorded = new WeakMap<HTMLCanvasElement, string>();
  const record = (canvas: HTMLCanvasElement, via: OverLimitCanvas['via']): void => {
    const key = `${canvas.width}x${canvas.height}`;
    if (recorded.get(canvas) === key) return;
    recorded.set(canvas, key);
    overLimit.push({ width: canvas.width, height: canvas.height, via });
  };

  const shim: Shim = {
    report: () => ({ variant, overLimit: [...overLimit], suppressed: { ...suppressed } }),
    reset: () => {
      overLimit.length = 0;
      recorded = new WeakMap();
      for (const key of Object.keys(suppressed)) delete suppressed[key];
    },
  };
  Object.defineProperty(window, '__iosCanvasLimit', { value: shim });

  // ── Sizing ────────────────────────────────────────────────────────────────
  const canvasProto = HTMLCanvasElement.prototype;
  for (const side of ['width', 'height'] as const) {
    const descriptor = Object.getOwnPropertyDescriptor(canvasProto, side);
    const get = descriptor?.get;
    const set = descriptor?.set;
    if (!descriptor || !get || !set) continue;
    Object.defineProperty(canvasProto, side, {
      ...descriptor,
      set(this: HTMLCanvasElement, value: number) {
        set.call(this, value);
        if (totalPixels >= 0) {
          sized.add(this);
          refused.delete(this);
          let total = 0;
          for (const canvas of sized) {
            if (!refused.has(canvas)) total += canvas.width * canvas.height;
          }
          if (total > totalPixels && this.width * this.height > 0) {
            refused.add(this);
            record(this, 'budget');
            return;
          }
        }
        if (isOver(this)) record(this, 'resize');
      },
    });
  }

  const getContext = canvasProto.getContext as (
    this: HTMLCanvasElement,
    type: string,
    options?: unknown,
  ) => RenderingContext | null;
  Object.defineProperty(canvasProto, 'getContext', {
    configurable: true,
    writable: true,
    value: function (this: HTMLCanvasElement, type: string, options?: unknown) {
      if (isOver(this)) {
        record(this, 'getContext');
        if (variant === 'null' && type === '2d') {
          count('getContext:2d');
          return null;
        }
      }
      return getContext.call(this, type, options);
    },
  });

  const toDataURL = canvasProto.toDataURL;
  canvasProto.toDataURL = function (this: HTMLCanvasElement, ...rest: [string?, number?]) {
    if (isOver(this)) {
      count('toDataURL');
      return 'data:,';
    }
    return toDataURL.apply(this, rest);
  };
  const toBlob = canvasProto.toBlob;
  canvasProto.toBlob = function (
    this: HTMLCanvasElement,
    callback: BlobCallback,
    ...rest: [string?, number?]
  ) {
    if (isOver(this)) {
      count('toBlob');
      setTimeout(() => callback(null), 0);
      return;
    }
    toBlob.call(this, callback, ...rest);
  };

  // ── 2D drawing ───────────────────────────────────────────────────────────
  const ctx2d = CanvasRenderingContext2D.prototype;
  type Method = (this: CanvasRenderingContext2D, ...args: unknown[]) => unknown;
  const patch = (name: string, replace: (original: Method) => Method): void => {
    const original = (ctx2d as unknown as Record<string, Method>)[name];
    if (typeof original !== 'function') return;
    Object.defineProperty(ctx2d, name, {
      configurable: true,
      writable: true,
      value: replace(original),
    });
  };
  for (const name of ['fillRect', 'fill', 'stroke', 'clearRect', 'fillText', 'strokeText']) {
    patch(
      name,
      (original) =>
        function (this: CanvasRenderingContext2D, ...rest: unknown[]) {
          if (isOver(this.canvas)) {
            count(name);
            return undefined;
          }
          return original.apply(this, rest);
        },
    );
  }
  patch(
    'putImageData',
    (original) =>
      function (this: CanvasRenderingContext2D, ...rest: unknown[]) {
        if (isOver(this.canvas)) {
          count('putImageData');
          return undefined;
        }
        return original.apply(this, rest);
      },
  );
  patch(
    'drawImage',
    (original) =>
      function (this: CanvasRenderingContext2D, ...rest: unknown[]) {
        if (isOver(this.canvas)) {
          count('drawImage:into');
          return undefined;
        }
        if (isOver(rest[0])) {
          count('drawImage:from');
          return undefined;
        }
        return original.apply(this, rest);
      },
  );
  patch(
    'getImageData',
    (original) =>
      function (this: CanvasRenderingContext2D, ...rest: unknown[]) {
        if (isOver(this.canvas)) {
          count('getImageData');
          const width = Math.abs(Number(rest[2]));
          const height = Math.abs(Number(rest[3]));
          return new ImageData(Math.max(1, width), Math.max(1, height));
        }
        return original.apply(this, rest);
      },
  );
  patch(
    'createPattern',
    (original) =>
      function (this: CanvasRenderingContext2D, ...rest: unknown[]) {
        if (isOver(rest[0])) {
          count('createPattern:from');
          // A pattern of one transparent pixel: filling with it draws nothing.
          const blank = document.createElement('canvas');
          blank.width = 1;
          blank.height = 1;
          return original.apply(this, [blank, ...rest.slice(1)]);
        }
        return original.apply(this, rest);
      },
  );

  // ── WebGL uploads ────────────────────────────────────────────────────────
  const glProtos: object[] = [WebGLRenderingContext.prototype];
  if (typeof WebGL2RenderingContext !== 'undefined')
    glProtos.push(WebGL2RenderingContext.prototype);
  for (const proto of glProtos) {
    for (const name of ['texImage2D', 'texSubImage2D']) {
      const original = (proto as Record<string, (...args: unknown[]) => unknown>)[name];
      if (typeof original !== 'function') continue;
      Object.defineProperty(proto, name, {
        configurable: true,
        writable: true,
        value: function (this: unknown, ...rest: unknown[]) {
          if (rest.some(isOver)) {
            count(`${name}:from`);
            return undefined;
          }
          return original.apply(this, rest);
        },
      });
    }
  }
}
