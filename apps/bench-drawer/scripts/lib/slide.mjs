import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DATA_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'data',
);

/** Where `fetch-data` puts the pyramid it makes from a slide called `name`. */
export const dziPath = (name) => path.join(DATA_DIR, name, `${name}.dzi`);

const CAMELYON16 = 'https://camelyon-dataset.s3.amazonaws.com/CAMELYON16/';

/**
 * The slide `fetch-data` downloads and the bench opens unless told otherwise:
 * a lymph node section, 45056x35840, 312 MiB. The md5 is the one in the
 * dataset's own checksum file.
 */
export const DEFAULT_SLIDE = {
  name: 'normal_108',
  url: `${CAMELYON16}images/normal_108.tif`,
  md5: '3714c9bb0d83aa0702aa48526dc340c1',
  licenceUrl: `${CAMELYON16}license.txt`,
  credit: 'CAMELYON16, Computational Pathology Group, Radboud University Medical Centre',
};

/** Does the text of CAMELYON16's `license.txt` still put the data under CC0? */
export function saysCC0(text) {
  return /data\s+set\s+is\s+available\s+under\s+CC0\b/i.test(text);
}
