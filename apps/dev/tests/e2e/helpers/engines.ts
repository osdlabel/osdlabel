/**
 * Skip reasons for specs that cannot run on every engine the suites cover
 * (`browser-projects.ts`). Each names the mechanism, so a reader can tell a
 * test that cannot run there from one that fails there.
 */

/**
 * The test drives touch (or pen) through a Chrome DevTools Protocol session,
 * `Input.dispatchTouchEvent` / `Input.dispatchMouseEvent` with
 * `pointerType: 'pen'`. Only Chromium exposes CDP (`newCDPSession` throws on
 * WebKit), and Playwright has no engine-neutral way to move, hold or cancel a
 * touch, or to press a pen: `page.touchscreen` only taps. A synthetic DOM
 * `TouchEvent` / `PointerEvent` would be untrusted and skip the platform's
 * pointer bookkeeping these specs exist to exercise (a real `pointercancel`,
 * a second contact), so it is no substitute.
 */
export const CDP_INPUT_ONLY =
  'drives touch/pen through a Chrome DevTools Protocol session (Input.dispatchTouchEvent / dispatchMouseEvent), which only Chromium exposes; Playwright has no engine-neutral touch move, hold, cancel or pen input';
