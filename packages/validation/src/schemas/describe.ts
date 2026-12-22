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

/** `value` as a JSON string, with `UNSEEN` characters escaped as well. */
function jsonQuoted(value: string): string {
  return JSON.stringify(value).replace(UNSEEN, (char) =>
    char
      .split('')
      .map((unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`)
      .join(''),
  );
}

/**
 * A declared `type`, quoted for an issue: as JSON (`jsonQuoted`), and cut to
 * its first `QUOTED_TYPE_LENGTH` code points, so the cut never splits a
 * surrogate pair.
 */
export function quotedType(type: string): string {
  let head = '';
  let points = 0;
  for (const point of type) {
    if (points === QUOTED_TYPE_LENGTH) return `${jsonQuoted(head)}…`;
    head += point;
    points++;
  }
  return jsonQuoted(type);
}

/** A value's kind, as an issue names it: `null`, `an array`, `a string`, `an object`. */
export function kindOf(value: unknown): string {
  if (value === null || value === undefined) return String(value);
  if (Array.isArray(value)) return 'an array';
  const kind = typeof value;
  return kind === 'object' ? 'an object' : `a ${kind}`;
}
