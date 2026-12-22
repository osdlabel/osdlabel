/**
 * How an issue names an untrusted value: by its kind, or as a string quoted
 * safely and cut short.
 */

/** The most of a declared `type` an issue quotes, in code points. */
const QUOTED_TYPE_LENGTH = 32;

/**
 * The characters JSON leaves raw that would reorder or hide the text of a
 * message around them: format characters (bidi overrides, zero-width marks)
 * and the line and paragraph separators.
 */
const UNSEEN = /[\p{Cf}\u2028\u2029]/gu;

/** Each character as the `\uXXXX` escapes of its UTF-16 units. */
function escaped(char: string): string {
  return char
    .split('')
    .map((unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`)
    .join('');
}

/** `value` as a JSON string, with `UNSEEN` characters escaped as well. */
function jsonQuoted(value: string): string {
  return JSON.stringify(value).replace(UNSEEN, escaped);
}

/**
 * The first `limit` code points of `text`, so the cut never splits a surrogate
 * pair, and `…` if that is not all of it.
 */
function cut(text: string, limit: number): { readonly head: string; readonly more: string } {
  let head = '';
  let points = 0;
  for (const point of text) {
    if (points === limit) return { head, more: '…' };
    head += point;
    points++;
  }
  return { head, more: '' };
}

/**
 * A declared `type`, quoted for an issue: as JSON (`jsonQuoted`), and cut to
 * its first `QUOTED_TYPE_LENGTH` code points.
 */
export function quotedType(type: string): string {
  const { head, more } = cut(type, QUOTED_TYPE_LENGTH);
  return jsonQuoted(head) + more;
}

/** `UNSEEN`, and the characters JSON itself escapes: controls and lone surrogates. */
const UNSAFE = /[\p{Cc}\p{Cf}\p{Cs}\u2028\u2029]/gu;

/**
 * Untrusted text that is itself part of a message, such as another library's
 * own, so it is not quoted: cut to `limit` code points, with every character
 * that would break, reorder or hide the text around it escaped.
 */
export function plainText(text: string, limit: number): string {
  const { head, more } = cut(text, limit);
  return head.replace(UNSAFE, escaped) + more;
}

/** A value's kind, as an issue names it: `null`, `an array`, `a string`, `an object`. */
export function kindOf(value: unknown): string {
  if (value === null || value === undefined) return String(value);
  if (Array.isArray(value)) return 'an array';
  const kind = typeof value;
  return kind === 'object' ? 'an object' : `a ${kind}`;
}
