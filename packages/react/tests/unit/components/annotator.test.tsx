import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { createImageId, type ImageSource } from '@osdlabel/viewer-api';
import { createAnnotationContextId, type AnnotationContext } from '@osdlabel/annotation-context';
import { mount, unmountAll, type Mounted } from '../mount.js';

// The grid mounts OSD viewers, which jsdom cannot host; the status bar is what
// is under test, so a stand-in grid is enough.
vi.mock('../../../src/components/GridView.js', () => ({
  default: () => <div data-testid="grid-stub" />,
}));

const { default: Annotator } = await import('../../../src/components/Annotator.js');
const { default: StatusBar } = await import('../../../src/components/StatusBar.js');
const { AnnotatorProvider, useAnnotator } = await import('../../../src/state/annotator-context.js');

const images: readonly ImageSource[] = [{ id: createImageId('img-1'), tileSource: 'x.png' }];
const contexts: readonly AnnotationContext[] = [
  { id: createAnnotationContextId('ctx-1'), label: 'General', tools: [{ type: 'rectangle' }] },
];

/**
 * `<Annotator showStatusBar>`, `contextLabel` and `noContextLabel` (#250) — the React counterpart of Solid's
 * `components/annotator.test.ts`. Solid toggles the prop through a signal;
 * here a runtime change is a re-render with the new value.
 */
describe('Annotator', () => {
  let raf: ReturnType<typeof vi.fn>;
  let caf: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    // Counts the FPS counter's frame loop without running it.
    raf = vi.fn(() => 1);
    caf = vi.fn();
    vi.stubGlobal('requestAnimationFrame', raf);
    vi.stubGlobal('cancelAnimationFrame', caf);
  });

  afterEach(() => {
    unmountAll();
    vi.unstubAllGlobals();
  });

  const statusBar = (m: Mounted) => m.container.querySelector('[data-testid="status-tool"]');
  const fps = (m: Mounted) => m.container.querySelector('[data-testid="status-fps"]');

  function render(
    props: {
      readonly showStatusBar?: boolean;
      readonly showFps?: boolean;
      readonly contexts?: readonly AnnotationContext[];
      readonly showContextSwitcher?: boolean;
      readonly contextLabel?: string;
      readonly noContextLabel?: string;
    } = {},
  ) {
    return <Annotator images={images} contexts={contexts} {...props} />;
  }

  function mountAnnotator(props: Parameters<typeof render>[0]): Mounted {
    const m = mount(render(props));
    expect(m.container.querySelector('[data-testid="annotator-root"]')).not.toBeNull();
    return m;
  }

  it('renders the status bar by default', () => {
    const m = mountAnnotator({});
    expect(statusBar(m)).not.toBeNull();
    expect(m.container.querySelector('[data-testid="status-context"]')).not.toBeNull();
    expect(m.container.querySelector('[data-testid="status-count"]')).not.toBeNull();
  });

  it('renders the status bar when showStatusBar is true', () => {
    const m = mountAnnotator({ showStatusBar: true });
    expect(statusBar(m)).not.toBeNull();
  });

  it('leaves the status bar out when showStatusBar is false', () => {
    const m = mountAnnotator({ showStatusBar: false });
    expect(statusBar(m)).toBeNull();
    expect(m.container.querySelector('[data-testid="status-context"]')).toBeNull();
    expect(m.container.querySelector('[data-testid="status-count"]')).toBeNull();
    // The rest of the layout is still there.
    expect(m.container.querySelector('[data-testid="grid-stub"]')).not.toBeNull();
    expect(m.container.querySelector('[data-testid="tool-navigate"]')).not.toBeNull();
  });

  it('follows a runtime change in both directions', () => {
    const m = mountAnnotator({ showStatusBar: true });
    expect(statusBar(m)).not.toBeNull();

    m.rerender(render({ showStatusBar: false }));
    expect(statusBar(m)).toBeNull();

    m.rerender(render({ showStatusBar: true }));
    expect(statusBar(m)).not.toBeNull();

    m.rerender(render({}));
    expect(statusBar(m)).not.toBeNull();
  });

  it('renders the FPS counter inside a shown bar', () => {
    const m = mountAnnotator({ showFps: true });
    expect(fps(m)).not.toBeNull();
    expect(raf).toHaveBeenCalled();
  });

  it('renders no FPS counter, and runs no frame loop, when the bar is hidden', () => {
    const m = mountAnnotator({ showStatusBar: false, showFps: true });
    expect(fps(m)).toBeNull();
    expect(raf).not.toHaveBeenCalled();
  });

  it('stops the FPS frame loop when the bar is hidden at runtime', () => {
    const m = mountAnnotator({ showStatusBar: true, showFps: true });
    expect(fps(m)).not.toBeNull();
    expect(caf).not.toHaveBeenCalled();

    m.rerender(render({ showStatusBar: false, showFps: true }));
    expect(fps(m)).toBeNull();
    expect(caf).toHaveBeenCalled();
  });

  it('reads contexts once, and follows displayedContextIds', () => {
    const [ctx1, ctx2] = [contexts[0]!.id, createAnnotationContextId('ctx-2')];
    let latest: ReturnType<typeof useAnnotator> | undefined;
    const Probe = () => {
      latest = useAnnotator();
      return null;
    };
    const tree = (label: string, ids: readonly (typeof ctx1)[]) => (
      <Annotator
        images={images}
        contexts={[{ ...contexts[0]!, label }]}
        displayedContextIds={ids}
        providerChildren={<Probe />}
      />
    );
    const m = mount(tree('One', [ctx1]));
    m.rerender(tree('Two', [ctx1, ctx2]));
    expect(latest!.contextState.contexts[0]!.label).toBe('One');
    expect(latest!.contextState.displayedContextIds).toEqual([ctx1, ctx2]);
  });

  describe('context labels', () => {
    const statusContext = (m: Mounted) =>
      m.container.querySelector('[data-testid="status-context"]')?.textContent;
    /** The switcher's label: the text beside its `<select>`. */
    const switcherLabel = (m: Mounted) =>
      m.container.querySelector('select')?.previousElementSibling;

    it('keeps the default wording', () => {
      const m = mountAnnotator({ showContextSwitcher: true });
      expect(statusContext(m)).toBe('Context: General');
      expect(switcherLabel(m)?.textContent).toBe('Context:');
    });

    it('shows "No context" by default when no context is active', () => {
      const m = mountAnnotator({ contexts: [] });
      expect(statusContext(m)).toBe('Context: No context');
    });

    it('relabels the status bar and the switcher with one prop', () => {
      const m = mountAnnotator({ showContextSwitcher: true, contextLabel: 'Task' });
      expect(statusContext(m)).toBe('Task: General');
      expect(switcherLabel(m)?.textContent).toBe('Task:');
    });

    it('shows noContextLabel when no context is active', () => {
      const m = mountAnnotator({ contexts: [], contextLabel: 'Task', noContextLabel: 'No task' });
      expect(statusContext(m)).toBe('Task: No task');
    });

    it('drops the label from both places for an empty contextLabel', () => {
      const m = mountAnnotator({ showContextSwitcher: true, contextLabel: '' });
      expect(statusContext(m)).toBe('General');
      const select = m.container.querySelector('select');
      expect(select).not.toBeNull();
      expect(select!.previousElementSibling).toBeNull();
    });

    it('follows runtime changes to both labels', () => {
      const base = { contexts: [], showContextSwitcher: true } as const;
      const m = mountAnnotator({ ...base, contextLabel: 'Task', noContextLabel: 'No task' });
      expect(statusContext(m)).toBe('Task: No task');
      expect(switcherLabel(m)?.textContent).toBe('Task:');

      m.rerender(render({ ...base, contextLabel: 'Study', noContextLabel: 'Pick a study' }));
      expect(statusContext(m)).toBe('Study: Pick a study');
      expect(switcherLabel(m)?.textContent).toBe('Study:');

      m.rerender(render(base));
      expect(statusContext(m)).toBe('Context: No context');
      expect(switcherLabel(m)?.textContent).toBe('Context:');
    });

    it('applies to a StatusBar a host composes itself', () => {
      const m = mount(
        <AnnotatorProvider>
          <StatusBar imageId={undefined} contextLabel="Task" noContextLabel="No task" />
        </AnnotatorProvider>,
      );
      expect(statusContext(m)).toBe('Task: No task');
    });
  });
});
