import type { ImageId } from '@osdlabel/viewer-api';
import { useAnnotator } from '../state/annotator-context.js';
import FpsCounter from './FpsCounter.js';

export interface StatusBarProps {
  readonly imageId: ImageId | undefined;
  readonly showFps?: boolean | undefined;
  /**
   * The word the status bar uses for an annotation context, without the colon
   * (default: `'Context'`). Rendered as the `Context:` prefix; an empty string
   * drops the prefix.
   */
  readonly contextLabel?: string | undefined;
  /** What the status bar shows when no context is active (default: `'No context'`). */
  readonly noContextLabel?: string | undefined;
}

export default function StatusBar({
  imageId,
  showFps,
  contextLabel = 'Context',
  noContextLabel = 'No context',
}: StatusBarProps) {
  const { uiState, contextState, annotationState } = useAnnotator();

  const activeContextLabel = (() => {
    if (!contextState.activeContextId) return noContextLabel;
    const ctx = contextState.contexts.find((c) => c.id === contextState.activeContextId);
    return ctx?.label ?? 'Unknown';
  })();

  const contextPrefix = contextLabel === '' ? '' : `${contextLabel}: `;

  const activeToolName = (() => {
    const tool = uiState.activeTool;
    if (tool === null) return 'Navigate';
    return tool.charAt(0).toUpperCase() + tool.slice(1);
  })();

  const totalAnnotationCount = (() => {
    if (!imageId) return 0;
    const imageAnns = annotationState.byImage[imageId];
    if (!imageAnns) return 0;
    return Object.keys(imageAnns).length;
  })();

  return (
    <div
      style={{
        padding: '4px 12px',
        background: '#111',
        color: '#aaa',
        display: 'flex',
        gap: '16px',
        alignItems: 'center',
        fontFamily: 'system-ui, sans-serif',
        fontSize: '12px',
        flexShrink: 0,
      }}
    >
      <span data-testid="status-context">
        {contextPrefix}
        <strong style={{ color: '#fff' }}>{activeContextLabel}</strong>
      </span>
      <span data-testid="status-tool">
        Tool: <strong style={{ color: '#fff' }}>{activeToolName}</strong>
      </span>
      <span data-testid="status-count">
        Annotations: <strong style={{ color: '#fff' }}>{totalAnnotationCount}</strong>
      </span>
      {showFps && <FpsCounter />}
    </div>
  );
}
