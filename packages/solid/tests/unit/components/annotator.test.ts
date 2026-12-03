import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createComponent, createSignal } from 'solid-js';
import { render } from 'solid-js/web';
import { createImageId, type ImageSource } from '@osdlabel/viewer-api';
import { createAnnotationContextId, type AnnotationContext } from '@osdlabel/annotation-context';

// The grid mounts OSD viewers, which jsdom cannot host; the status bar is what
// is under test, so a stand-in grid is enough.
vi.mock('../../../src/components/GridView.js', () => ({
  default: () => {
    const el = document.createElement('div');
    el.dataset.testid = 'grid-stub';
    return el;
  },
}));

const { default: Annotator } = await import('../../../src/components/Annotator.js');
const { default: StatusBar } = await import('../../../src/components/StatusBar.js');
const { AnnotatorProvider } = await import('../../../src/state/annotator-context.js');

const images: readonly ImageSource[] = [{ id: createImageId('img-1'), tileSource: 'x.png' }];
const contexts: readonly AnnotationContext[] = [
  { id: createAnnotationContextId('ctx-1'), label: 'General', tools: [{ type: 'rectangle' }] },
];

/**
 * `<Annotator showStatusBar>`, `contextLabel` and `noContextLabel` (#250). React mirrors these in its
 * `components/annotator.test.tsx`.
 */
describe('Annotator', () => {
  let dispose: (() => void) | undefined;
  let container: HTMLDivElement;
  let raf: ReturnType<typeof vi.fn>;
  let caf: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    // Counts the FPS counter's frame loop without running it.
    raf = vi.fn(() => 1);
    caf = vi.fn();
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', caf);
  });

  afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  const statusBar = () => container.querySelector('[data-testid="status-tool"]');
  const fps = () => container.querySelector('[data-testid="status-fps"]');

  function mountAnnotator(props: {
    readonly showStatusBar?: () => boolean | undefined;
    readonly showFps?: boolean;
    readonly contexts?: readonly AnnotationContext[];
    readonly showContextSwitcher?: boolean;
    readonly contextLabel?: () => string | undefined;
    readonly noContextLabel?: () => string | undefined;
  }): void {
    dispose = render(
      () =>
        createComponent(Annotator, {
          images,
          contexts: props.contexts ?? contexts,
          showContextSwitcher: props.showContextSwitcher,
          get showStatusBar() {
            return props.showStatusBar?.();
          },
          get contextLabel() {
            return props.contextLabel?.();
          },
          get noContextLabel() {
            return props.noContextLabel?.();
          },
          showFps: props.showFps,
        }),
      container,
    );
    expect(container.querySelector('[data-testid="annotator-root"]')).not.toBeNull();
  }

  it('renders the status bar by default', () => {
    mountAnnotator({});
    expect(statusBar()).not.toBeNull();
    expect(container.querySelector('[data-testid="status-context"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="status-count"]')).not.toBeNull();
  });

  it('renders the status bar when showStatusBar is true', () => {
    mountAnnotator({ showStatusBar: () => true });
    expect(statusBar()).not.toBeNull();
  });

  it('leaves the status bar out when showStatusBar is false', () => {
    mountAnnotator({ showStatusBar: () => false });
    expect(statusBar()).toBeNull();
    expect(container.querySelector('[data-testid="status-context"]')).toBeNull();
    expect(container.querySelector('[data-testid="status-count"]')).toBeNull();
    // The rest of the layout is still there.
    expect(container.querySelector('[data-testid="grid-stub"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="tool-navigate"]')).not.toBeNull();
  });

  it('follows a runtime change in both directions', () => {
    const [show, setShow] = createSignal<boolean | undefined>(true);
    mountAnnotator({ showStatusBar: show });
    expect(statusBar()).not.toBeNull();

    setShow(false);
    expect(statusBar()).toBeNull();

    setShow(true);
    expect(statusBar()).not.toBeNull();

    setShow(undefined);
    expect(statusBar()).not.toBeNull();
  });

  it('renders the FPS counter inside a shown bar', () => {
    mountAnnotator({ showFps: true });
    expect(fps()).not.toBeNull();
    expect(raf).toHaveBeenCalled();
  });

  it('renders no FPS counter, and runs no frame loop, when the bar is hidden', () => {
    mountAnnotator({ showStatusBar: () => false, showFps: true });
    expect(fps()).toBeNull();
    expect(raf).not.toHaveBeenCalled();
  });

  it('stops the FPS frame loop when the bar is hidden at runtime', () => {
    const [show, setShow] = createSignal(true);
    mountAnnotator({ showStatusBar: show, showFps: true });
    expect(fps()).not.toBeNull();
    expect(caf).not.toHaveBeenCalled();

    setShow(false);
    expect(fps()).toBeNull();
    expect(caf).toHaveBeenCalled();
  });

  describe('context labels', () => {
    const statusContext = () =>
      container.querySelector('[data-testid="status-context"]')?.textContent;
    /** The switcher's label: the text beside its `<select>`. */
    const switcherLabel = () => container.querySelector('select')?.previousElementSibling;

    it('keeps the default wording', () => {
      mountAnnotator({ showContextSwitcher: true });
      expect(statusContext()).toBe('Context: General');
      expect(switcherLabel()?.textContent).toBe('Context:');
    });

    it('shows "No context" by default when no context is active', () => {
      mountAnnotator({ contexts: [] });
      expect(statusContext()).toBe('Context: No context');
    });

    it('relabels the status bar and the switcher with one prop', () => {
      mountAnnotator({ showContextSwitcher: true, contextLabel: () => 'Task' });
      expect(statusContext()).toBe('Task: General');
      expect(switcherLabel()?.textContent).toBe('Task:');
    });

    it('shows noContextLabel when no context is active', () => {
      mountAnnotator({
        contexts: [],
        contextLabel: () => 'Task',
        noContextLabel: () => 'No task',
      });
      expect(statusContext()).toBe('Task: No task');
    });

    it('drops the label from both places for an empty contextLabel', () => {
      mountAnnotator({ showContextSwitcher: true, contextLabel: () => '' });
      expect(statusContext()).toBe('General');
      const select = container.querySelector('select');
      expect(select).not.toBeNull();
      expect(select!.previousElementSibling).toBeNull();
    });

    it('follows runtime changes to both labels', () => {
      const [label, setLabel] = createSignal<string | undefined>('Task');
      const [none, setNone] = createSignal<string | undefined>('No task');
      mountAnnotator({
        contexts: [],
        showContextSwitcher: true,
        contextLabel: label,
        noContextLabel: none,
      });
      expect(statusContext()).toBe('Task: No task');
      expect(switcherLabel()?.textContent).toBe('Task:');

      setLabel('Study');
      setNone('Pick a study');
      expect(statusContext()).toBe('Study: Pick a study');
      expect(switcherLabel()?.textContent).toBe('Study:');

      setLabel(undefined);
      setNone(undefined);
      expect(statusContext()).toBe('Context: No context');
      expect(switcherLabel()?.textContent).toBe('Context:');
    });

    it('applies to a StatusBar a host composes itself', () => {
      dispose = render(
        () =>
          createComponent(AnnotatorProvider, {
            get children() {
              return createComponent(StatusBar, {
                imageId: undefined,
                contextLabel: 'Task',
                noContextLabel: 'No task',
              });
            },
          }),
        container,
      );
      expect(statusContext()).toBe('Task: No task');
    });
  });
});
