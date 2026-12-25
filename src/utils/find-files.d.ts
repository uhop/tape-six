/**
 * What one entry of a file list names: a file or the matches of a glob pattern (`files`), a
 * folder, or a `problem` that says why it names nothing. Paths are relative to `rootFolder`, with
 * forward slashes.
 */
export const findFiles: (
  rootFolder: string,
  item: string
) => Promise<{files?: string[]; folder?: string; problem?: string}>;

export default findFiles;
