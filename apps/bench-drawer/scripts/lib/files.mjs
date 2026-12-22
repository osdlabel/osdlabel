import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * A path from the command line, relative to where the user typed it. pnpm runs
 * scripts from the package folder and leaves the original one in INIT_CWD.
 */
export const resolveUserPath = (p) => path.resolve(process.env.INIT_CWD ?? process.cwd(), p);

/**
 * A new, empty folder next to `folder`, to build it in and then rename. The name
 * is unique, so it is never a file or folder that was already there.
 */
export const makeTempFolder = (folder) => fs.mkdtempSync(`${folder}.part-`);

/** Only a slide this script fetched is deleted after conversion, never a `--from` file. */
export const deletesSource = ({ from, keep }) => from === undefined && !keep;

/** Throw unless `file` has the expected digest. Never changes or deletes it. */
export async function verifyFile(file, algorithm, digest) {
  const hash = createHash(algorithm);
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  const got = hash.digest('hex');
  if (got !== digest) {
    throw new Error(
      `checksum mismatch for ${file}: ${algorithm} ${got}, expected ${digest}\n` +
        'The file was left alone. Move or delete it to download it again.',
    );
  }
}
