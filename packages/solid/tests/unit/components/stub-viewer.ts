import { vi } from 'vitest';

/**
 * An OSD viewer as far as `FabricOverlay` needs one, at an identity view, for
 * tests that want the real overlay and Fabric canvas: jsdom cannot host the
 * real viewer. A test mocks `openseadragon` with {@link mockOpenSeadragon} and
 * `@osdlabel/osd-helper`'s `prepareViewer` and `openImage`, then opens the
 * viewers with {@link openViewers}.
 */
const openHandlers: (() => void)[] = [];

/** Reports every viewer created since the last call as open, creating its overlay. */
export function openViewers(): void {
  for (const open of openHandlers.splice(0)) open();
}

function createViewer(options: { readonly element: HTMLElement }): unknown {
  const size = { x: 800, y: 600 };
  const same = (p: { x: number; y: number }) => ({ x: p.x, y: p.y });
  return {
    canvas: options.element,
    viewport: {
      getContainerSize: () => size,
      getFlip: () => false,
      setFlip: vi.fn(),
      getRotation: () => 0,
      setRotation: vi.fn(),
      applyConstraints: vi.fn(),
      resize: vi.fn(),
      pointFromPixel: same,
      imageToViewerElementCoordinates: same,
      viewerElementToImageCoordinates: same,
    },
    drawer: { canvas: document.createElement('canvas') },
    world: { getItemCount: () => 0, getItemAt: () => ({ getContentSize: () => size }) },
    isOpen: () => false,
    forceResize: vi.fn(),
    setMouseNavEnabled: vi.fn(),
    addHandler: (event: string, handler: () => void) => {
      if (event === 'open') openHandlers.push(handler);
    },
    removeHandler: vi.fn(),
    close: vi.fn(),
    destroy: vi.fn(),
  };
}

/** The `openseadragon` module with only its constructor replaced; `MouseTracker` and the rest stay real. */
export async function mockOpenSeadragon(): Promise<{ readonly default: unknown }> {
  const actual = await vi.importActual<{ readonly default: object }>('openseadragon');
  return {
    default: Object.assign(
      (options: { readonly element: HTMLElement }) => createViewer(options),
      actual.default,
    ),
  };
}
