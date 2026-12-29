import { describe, expect, it } from 'vitest';
import type { ToolType } from '@osdlabel/annotation';
import type {
  AnnotationContext,
  AnnotationContextId,
  ConstraintStatus,
} from '@osdlabel/annotation-context';
import type { AnnotationId } from '@osdlabel/annotation';
import type { ImageId } from '@osdlabel/viewer-api';
import { DEFAULT_KEYBOARD_SHORTCUTS, mapKeyEventToActions } from '../../src/keyboard.js';
import type { KeyboardMappingState } from '../../src/keyboard.js';
import { computeConstraintStatus } from '../../src/constraints.js';
import {
  createInitialContextState,
  createInitialAnnotationState,
} from '../../src/initial-state.js';

/**
 * Every tool the constraint layer knows about, taken from the constraint layer
 * itself rather than listed here.
 *
 * A hand-written list silently forecloses tests: while `segmentationBrush` was
 * missing from it, `ALL_ENABLED.segmentationBrush` was `undefined`, so any test
 * of the brush's shortcut would have thrown on `.enabled` instead of failing
 * meaningfully — and so none was written. Deriving it means a new tool shows up
 * here the moment it is added.
 */
const TOOL_TYPES: readonly ToolType[] = Object.keys(
  computeConstraintStatus(createInitialContextState(), createInitialAnnotationState(), undefined),
) as ToolType[];

const ALL_ENABLED: ConstraintStatus = Object.fromEntries(
  TOOL_TYPES.map((type) => [type, { enabled: true, currentCount: 0, maxCount: null }]),
) as ConstraintStatus;

const NONE_ENABLED: ConstraintStatus = Object.fromEntries(
  TOOL_TYPES.map((type) => [type, { enabled: false, currentCount: 1, maxCount: 1 }]),
) as ConstraintStatus;

const STATE: KeyboardMappingState = {
  activeTool: null,
  activeCellIndex: 3,
  gridColumns: 2,
  gridRows: 2,
  selectedAnnotationId: null,
  activeImageId: undefined,
};

describe('mapKeyEventToActions — tonal adjustments', () => {
  it('maps Shift+C to INCREASE_CONTRAST for the active cell', () => {
    const actions = mapKeyEventToActions('C', true, DEFAULT_KEYBOARD_SHORTCUTS, STATE, ALL_ENABLED);
    expect(actions).toEqual([{ type: 'INCREASE_CONTRAST', payload: { cellIndex: 3 } }]);
  });

  it('maps Shift+X to DECREASE_CONTRAST for the active cell', () => {
    const actions = mapKeyEventToActions('X', true, DEFAULT_KEYBOARD_SHORTCUTS, STATE, ALL_ENABLED);
    expect(actions).toEqual([{ type: 'DECREASE_CONTRAST', payload: { cellIndex: 3 } }]);
  });

  it('maps Shift+E / Shift+D to the exposure actions', () => {
    expect(mapKeyEventToActions('E', true, DEFAULT_KEYBOARD_SHORTCUTS, STATE, ALL_ENABLED)).toEqual(
      [{ type: 'INCREASE_EXPOSURE', payload: { cellIndex: 3 } }],
    );
    expect(mapKeyEventToActions('D', true, DEFAULT_KEYBOARD_SHORTCUTS, STATE, ALL_ENABLED)).toEqual(
      [{ type: 'DECREASE_EXPOSURE', payload: { cellIndex: 3 } }],
    );
  });

  it('leaves the unshifted tool shortcuts on c / x alone', () => {
    // 'c' without Shift is the circle tool, not contrast.
    expect(
      mapKeyEventToActions('c', false, DEFAULT_KEYBOARD_SHORTCUTS, STATE, ALL_ENABLED),
    ).toEqual([{ type: 'SET_ACTIVE_TOOL', payload: 'circle' }]);
    // 'x' is unbound.
    expect(
      mapKeyEventToActions('x', false, DEFAULT_KEYBOARD_SHORTCUTS, STATE, ALL_ENABLED),
    ).toEqual([]);
  });
});

describe('mapKeyEventToActions — annotation context cycling', () => {
  const ctxId = (s: string): AnnotationContextId => s as AnnotationContextId;
  const imgId = (s: string): ImageId => s as ImageId;

  const makeContext = (id: string, imageIds?: readonly ImageId[]): AnnotationContext => ({
    id: ctxId(id),
    label: id,
    tools: [],
    ...(imageIds !== undefined ? { imageIds } : {}),
  });

  const CONTEXTS = [makeContext('a'), makeContext('b'), makeContext('c')];

  const withContexts = (activeContextId: AnnotationContextId | null): KeyboardMappingState => ({
    ...STATE,
    contexts: CONTEXTS,
    activeContextId,
  });

  it("maps '.' to the next context and ',' to the previous one", () => {
    expect(
      mapKeyEventToActions(
        '.',
        false,
        DEFAULT_KEYBOARD_SHORTCUTS,
        withContexts(ctxId('a')),
        ALL_ENABLED,
      ),
    ).toEqual([{ type: 'SET_ACTIVE_CONTEXT', payload: ctxId('b') }]);

    expect(
      mapKeyEventToActions(
        ',',
        false,
        DEFAULT_KEYBOARD_SHORTCUTS,
        withContexts(ctxId('b')),
        ALL_ENABLED,
      ),
    ).toEqual([{ type: 'SET_ACTIVE_CONTEXT', payload: ctxId('a') }]);
  });

  it('wraps around at both ends', () => {
    expect(
      mapKeyEventToActions(
        '.',
        false,
        DEFAULT_KEYBOARD_SHORTCUTS,
        withContexts(ctxId('c')),
        ALL_ENABLED,
      ),
    ).toEqual([{ type: 'SET_ACTIVE_CONTEXT', payload: ctxId('a') }]);

    expect(
      mapKeyEventToActions(
        ',',
        false,
        DEFAULT_KEYBOARD_SHORTCUTS,
        withContexts(ctxId('a')),
        ALL_ENABLED,
      ),
    ).toEqual([{ type: 'SET_ACTIVE_CONTEXT', payload: ctxId('c') }]);
  });

  it("accepts the shifted '>' / '<' variants of the default bindings", () => {
    expect(
      mapKeyEventToActions(
        '>',
        true,
        DEFAULT_KEYBOARD_SHORTCUTS,
        withContexts(ctxId('a')),
        ALL_ENABLED,
      ),
    ).toEqual([{ type: 'SET_ACTIVE_CONTEXT', payload: ctxId('b') }]);

    expect(
      mapKeyEventToActions(
        '<',
        true,
        DEFAULT_KEYBOARD_SHORTCUTS,
        withContexts(ctxId('b')),
        ALL_ENABLED,
      ),
    ).toEqual([{ type: 'SET_ACTIVE_CONTEXT', payload: ctxId('a') }]);
  });

  it('activates the first / last context when none is active yet', () => {
    expect(
      mapKeyEventToActions('.', false, DEFAULT_KEYBOARD_SHORTCUTS, withContexts(null), ALL_ENABLED),
    ).toEqual([{ type: 'SET_ACTIVE_CONTEXT', payload: ctxId('a') }]);

    expect(
      mapKeyEventToActions(',', false, DEFAULT_KEYBOARD_SHORTCUTS, withContexts(null), ALL_ENABLED),
    ).toEqual([{ type: 'SET_ACTIVE_CONTEXT', payload: ctxId('c') }]);
  });

  it('skips contexts not scoped to the active image', () => {
    const state: KeyboardMappingState = {
      ...STATE,
      activeImageId: imgId('img-1'),
      contexts: [makeContext('a'), makeContext('b', [imgId('other')]), makeContext('c')],
      activeContextId: ctxId('a'),
    };
    expect(
      mapKeyEventToActions('.', false, DEFAULT_KEYBOARD_SHORTCUTS, state, ALL_ENABLED),
    ).toEqual([{ type: 'SET_ACTIVE_CONTEXT', payload: ctxId('c') }]);
  });

  it('emits nothing when there is no other context to cycle to', () => {
    const single = withContexts(ctxId('a'));
    expect(
      mapKeyEventToActions(
        '.',
        false,
        DEFAULT_KEYBOARD_SHORTCUTS,
        { ...single, contexts: [makeContext('a')] },
        ALL_ENABLED,
      ),
    ).toEqual([]);

    // No contexts configured at all — the state fields are optional.
    expect(
      mapKeyEventToActions('.', false, DEFAULT_KEYBOARD_SHORTCUTS, STATE, ALL_ENABLED),
    ).toEqual([]);
  });

  it('does not collide with the other punctuation shortcuts', () => {
    const state = withContexts(ctxId('a'));
    // Grid row / column bindings still win on their own keys.
    expect(
      mapKeyEventToActions('[', false, DEFAULT_KEYBOARD_SHORTCUTS, state, ALL_ENABLED),
    ).toEqual([{ type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 1 } }]);
    expect(
      mapKeyEventToActions('-', false, DEFAULT_KEYBOARD_SHORTCUTS, state, ALL_ENABLED),
    ).toEqual([{ type: 'SET_GRID_DIMENSIONS', payload: { columns: 1, rows: 2 } }]);
  });
});

describe('Delete of an annotation outside the active context', () => {
  const state = (over: Partial<KeyboardMappingState>): KeyboardMappingState => ({
    ...STATE,
    activeImageId: 'img-1' as ImageId,
    selectedAnnotationId: 'ann-1' as AnnotationId,
    activeContextId: 'ctx-a' as AnnotationContextId,
    ...over,
  });
  const press = (key: string, over: Partial<KeyboardMappingState>) =>
    mapKeyEventToActions(key, false, DEFAULT_KEYBOARD_SHORTCUTS, state(over), ALL_ENABLED);

  it.each(['Delete', 'Backspace'])('%s leaves a read-only annotation alone (#271)', (key) => {
    expect(press(key, { selectedAnnotationContextId: 'ctx-b' as AnnotationContextId })).toEqual([]);
    expect(
      press(key, {
        selectedAnnotationContextId: 'ctx-a' as AnnotationContextId,
        activeContextId: null,
      }),
    ).toEqual([]);
  });

  it.each(['Delete', 'Backspace'])('%s leaves an annotation no cell shows alone', (key) => {
    expect(press(key, { isSelectedAnnotationShown: false })).toEqual([]);
    expect(press(key, { isSelectedAnnotationShown: true })).toHaveLength(2);
  });

  it.each(['Delete', 'Backspace'])('%s deletes one of the active context', (key) => {
    const actions = press(key, { selectedAnnotationContextId: 'ctx-a' as AnnotationContextId });
    expect(actions.map((a) => a.type)).toEqual(['DELETE_ANNOTATION', 'SET_SELECTED_ANNOTATION']);
  });
});

describe('Delete over a cell with no image', () => {
  const imgId = (s: string): ImageId => s as ImageId;
  const annId = (s: string): AnnotationId => s as AnnotationId;

  it('deletes the selected annotation when the active cell shows an image', () => {
    const state: KeyboardMappingState = {
      ...STATE,
      activeImageId: imgId('img-1'),
      selectedAnnotationId: annId('ann-1'),
    };

    expect(
      mapKeyEventToActions('Delete', false, DEFAULT_KEYBOARD_SHORTCUTS, state, ALL_ENABLED),
    ).toEqual([
      { type: 'DELETE_ANNOTATION', payload: { id: annId('ann-1'), imageId: imgId('img-1') } },
      { type: 'SET_SELECTED_ANNOTATION', payload: null },
    ]);
  });

  it('emits nothing when the active cell has been emptied', () => {
    // Unassigning a cell deliberately leaves `selectedAnnotationId` set, because
    // another cell may still be showing that image. This is what makes that
    // safe: with no active image, Delete is a no-op rather than removing an
    // annotation the user cannot see in the cell they are acting on.
    const state: KeyboardMappingState = {
      ...STATE,
      activeImageId: undefined,
      selectedAnnotationId: annId('ann-1'),
    };

    expect(
      mapKeyEventToActions('Delete', false, DEFAULT_KEYBOARD_SHORTCUTS, state, ALL_ENABLED),
    ).toEqual([]);
  });
});

describe('cell-selection shortcuts are screened against the grid', () => {
  const grid = (gridColumns: number, gridRows: number): KeyboardMappingState => ({
    ...STATE,
    gridColumns,
    gridRows,
  });

  it('selects a cell that the grid renders', () => {
    expect(
      mapKeyEventToActions('4', false, DEFAULT_KEYBOARD_SHORTCUTS, grid(2, 2), ALL_ENABLED),
    ).toEqual([{ type: 'SET_ACTIVE_CELL', payload: 3 }]);
  });

  it('emits nothing for a digit past the end of the grid', () => {
    // The default grid is 1x1, so `2` names a cell nobody can see. Letting it
    // through leaves every action keyed on the active cell editing offscreen
    // state, and the filmstrip's clear affordance vanishes with no visible
    // cause.
    expect(
      mapKeyEventToActions('2', false, DEFAULT_KEYBOARD_SHORTCUTS, grid(1, 1), ALL_ENABLED),
    ).toEqual([]);

    expect(
      mapKeyEventToActions('9', false, DEFAULT_KEYBOARD_SHORTCUTS, grid(1, 1), ALL_ENABLED),
    ).toEqual([]);
  });

  it('counts rows as well as columns when deciding what exists', () => {
    // A guard that only looked at `gridColumns` would reject cell 2 on a 2x2.
    expect(
      mapKeyEventToActions('3', false, DEFAULT_KEYBOARD_SHORTCUTS, grid(2, 2), ALL_ENABLED),
    ).toEqual([{ type: 'SET_ACTIVE_CELL', payload: 2 }]);

    expect(
      mapKeyEventToActions('3', false, DEFAULT_KEYBOARD_SHORTCUTS, grid(2, 1), ALL_ENABLED),
    ).toEqual([]);
  });

  it('always allows the first cell', () => {
    expect(
      mapKeyEventToActions('1', false, DEFAULT_KEYBOARD_SHORTCUTS, grid(1, 1), ALL_ENABLED),
    ).toEqual([{ type: 'SET_ACTIVE_CELL', payload: 0 }]);
  });
});

describe('mapKeyEventToActions — the segmentation brush', () => {
  it('selects the brush on its shortcut key', () => {
    expect(
      mapKeyEventToActions('b', false, DEFAULT_KEYBOARD_SHORTCUTS, STATE, ALL_ENABLED),
    ).toEqual([{ type: 'SET_ACTIVE_TOOL', payload: 'segmentationBrush' }]);
  });

  it('refuses when the active context does not allow the brush', () => {
    // The toolbar shows the button disabled; the shortcut has to agree, or the
    // keyboard becomes a way around a constraint the UI enforces.
    expect(
      mapKeyEventToActions('b', false, DEFAULT_KEYBOARD_SHORTCUTS, STATE, NONE_ENABLED),
    ).toEqual([]);
  });

  it('does not fire on Shift+B', () => {
    expect(mapKeyEventToActions('B', true, DEFAULT_KEYBOARD_SHORTCUTS, STATE, ALL_ENABLED)).toEqual(
      [],
    );
  });

  it('leaves the bracket keys to the grid when the brush is not handling them', () => {
    // `]` / `[` are bound to both brush radius and grid rows. The tool consumes
    // them first via `activeToolKeyHandlerRef` while it is active; this map is
    // what runs otherwise, and it must still resize the grid.
    expect(
      mapKeyEventToActions(']', false, DEFAULT_KEYBOARD_SHORTCUTS, STATE, ALL_ENABLED),
    ).toEqual([{ type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 3 } }]);
    expect(
      mapKeyEventToActions('[', false, DEFAULT_KEYBOARD_SHORTCUTS, STATE, ALL_ENABLED),
    ).toEqual([{ type: 'SET_GRID_DIMENSIONS', payload: { columns: 2, rows: 1 } }]);
  });

  it('binds the brush-radius keys to the same physical keys', () => {
    // Not a restatement of the map: this pins the collision the tool's
    // key-consumption order exists to resolve. If the defaults are ever split
    // apart, that ordering logic becomes dead code and should be revisited.
    expect(DEFAULT_KEYBOARD_SHORTCUTS.increaseBrushRadius).toBe(
      DEFAULT_KEYBOARD_SHORTCUTS.increaseGridRows,
    );
    expect(DEFAULT_KEYBOARD_SHORTCUTS.decreaseBrushRadius).toBe(
      DEFAULT_KEYBOARD_SHORTCUTS.decreaseGridRows,
    );
  });
});

describe('mapKeyEventToActions — New mask', () => {
  const selected = 'mask-1' as AnnotationId;
  const brush: KeyboardMappingState = {
    ...STATE,
    activeTool: 'segmentationBrush',
    selectedAnnotationId: selected,
  };

  it('deselects and keeps the brush, so the next stroke creates a mask', () => {
    const actions = mapKeyEventToActions(
      'n',
      false,
      DEFAULT_KEYBOARD_SHORTCUTS,
      brush,
      ALL_ENABLED,
    );
    expect(actions).toEqual([{ type: 'SET_SELECTED_ANNOTATION', payload: null }]);
    expect(actions.some((a) => a.type === 'SET_ACTIVE_TOOL')).toBe(false);
  });

  it('never leaves the brush, unlike a second cancel', () => {
    const nothingSelected = { ...brush, selectedAnnotationId: null };
    expect(
      mapKeyEventToActions('n', false, DEFAULT_KEYBOARD_SHORTCUTS, nothingSelected, ALL_ENABLED),
    ).toEqual([]);
    expect(
      mapKeyEventToActions(
        'Escape',
        false,
        DEFAULT_KEYBOARD_SHORTCUTS,
        nothingSelected,
        ALL_ENABLED,
      ),
    ).toEqual([{ type: 'SET_ACTIVE_TOOL', payload: null }]);
  });

  it('does nothing outside the brush', () => {
    for (const activeTool of [null, 'select', 'rectangle', 'polyline'] as const) {
      expect(
        mapKeyEventToActions(
          'n',
          false,
          DEFAULT_KEYBOARD_SHORTCUTS,
          { ...brush, activeTool },
          ALL_ENABLED,
        ),
      ).toEqual([]);
    }
  });

  it('does not collide with toggleNegative on Shift+N', () => {
    expect(DEFAULT_KEYBOARD_SHORTCUTS.newMask).toBe('n');
    expect(DEFAULT_KEYBOARD_SHORTCUTS.toggleNegative).toBe('N');
    expect(mapKeyEventToActions('N', true, DEFAULT_KEYBOARD_SHORTCUTS, brush, ALL_ENABLED)).toEqual(
      [{ type: 'TOGGLE_NEGATIVE', payload: { cellIndex: 3 } }],
    );
  });

  it('does nothing at the limit, where the button is disabled', () => {
    // The selected mask is what keeps the brush enabled at its limit; the
    // key used to deselect it, which switched the brush off.
    const atLimit: ConstraintStatus = {
      ...ALL_ENABLED,
      segmentationBrush: { enabled: true, currentCount: 1, maxCount: 1 },
    };
    expect(mapKeyEventToActions('n', false, DEFAULT_KEYBOARD_SHORTCUTS, brush, atLimit)).toEqual(
      [],
    );
    const belowLimit: ConstraintStatus = {
      ...ALL_ENABLED,
      segmentationBrush: { enabled: true, currentCount: 1, maxCount: 2 },
    };
    expect(mapKeyEventToActions('n', false, DEFAULT_KEYBOARD_SHORTCUTS, brush, belowLimit)).toEqual(
      [{ type: 'SET_SELECTED_ANNOTATION', payload: null }],
    );
  });

  it('follows a rebinding', () => {
    const shortcuts = { ...DEFAULT_KEYBOARD_SHORTCUTS, newMask: 'm' };
    expect(mapKeyEventToActions('n', false, shortcuts, brush, ALL_ENABLED)).toEqual([]);
    expect(mapKeyEventToActions('m', false, shortcuts, brush, ALL_ENABLED)).toEqual([
      { type: 'SET_SELECTED_ANNOTATION', payload: null },
    ]);
  });
});

describe('computeConstraintStatus — tool coverage', () => {
  it('reports on the segmentation brush like every other tool', () => {
    // The constraint layer's tool list is what the toolbar and the keyboard
    // both read. A tool missing from it is invisible to constraints: its
    // status is `undefined`, the toolbar renders no button, and the shortcut
    // throws on `.enabled`.
    expect(TOOL_TYPES).toContain('segmentationBrush');
    expect(TOOL_TYPES).toEqual(
      expect.arrayContaining([
        'rectangle',
        'circle',
        'line',
        'point',
        'polyline',
        'freeHandPath',
        'segmentationBrush',
      ]),
    );
    expect(TOOL_TYPES).toHaveLength(7);
  });
});
