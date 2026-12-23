// The candidate owners of `actions` and the constraint status, over the same state.
import { createMemo, createRoot, onCleanup } from 'solid-js';
import {
  createActions,
  createAnnotationStore,
  createAnnotatorStore,
  createConstraintStatus,
  createContextStore,
  createUIStore,
} from '../../dist/state/index.js';
import { computeConstraintStatus } from 'osdlabel';

function parts() {
  const a = createAnnotationStore();
  const u = createUIStore();
  const c = createContextStore();
  const image = () => u.state.gridAssignments[u.state.activeCellIndex];
  const compute = () =>
    computeConstraintStatus(c.state, a.state, image(), u.state.selectedAnnotationId);
  const memo = () =>
    createConstraintStatus(c.state, a.state, image, () => u.state.selectedAnnotationId);
  const actions = () =>
    createActions(a.setState, u.setState, c.setState, c.state, u.state, a.state);
  return { a, u, c, compute, memo, actions };
}
const state = (p) => ({ annotationState: p.a.state, uiState: p.u.state, contextState: p.c.state });

export const alternatives = {
  /** (a) the draft: a root the store owns. */
  a_root: () => {
    return createRoot((dispose) => {
      const p = parts();
      return { ...state(p), actions: p.actions(), constraintStatus: p.memo(), dispose };
    });
  },
  /** (a'), what a host writes if we forget the root. */
  a_bareMemo: () => {
    const p = parts();
    return { ...state(p), actions: p.actions(), constraintStatus: p.memo() };
  },
  /** (b) the issue comment: state only. */
  b_stateOnly: () => {
    const p = parts();
    return { ...state(p), actions: p.actions() /* the provider's, here only to drive it */ };
  },
  /** (c) a memo made on first read, by whoever reads first. */
  c_lazyNaive: () => {
    const p = parts();
    let memo;
    return { ...state(p), actions: p.actions(), constraintStatus: () => (memo ??= p.memo())() };
  },
  /** (c) the same, in its own root, so it needs a dispose again. */
  c_lazyRoot: () => {
    const p = parts();
    let memo;
    let dispose = () => {};
    return {
      ...state(p),
      actions: p.actions(),
      constraintStatus: () => (memo ??= createRoot((d) => ((dispose = d), p.memo())))(),
      dispose: () => dispose(),
    };
  },
  /** (d) derived on every read. */
  d_derived: () => {
    const p = parts();
    return { ...state(p), actions: p.actions(), constraintStatus: p.compute };
  },
  /** (e) derived on read behind a plain keyed cache: the prototype's store. */
  e_keyed: () => createAnnotatorStore(),
};
export { createMemo, onCleanup };
