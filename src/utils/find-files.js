// @ts-self-types="./find-files.d.ts"

import {promises as fsp} from 'node:fs';
import path from 'node:path';

const wildcardRe = /[*?[{]|[@+!?]\(/,
  nodeModulesRe = /(?:^|\/)node_modules(?:\/|$)/;

const toPosix =
  path.sep === path.win32.sep
    ? name => name.replaceAll(path.win32.sep, path.posix.sep)
    : name => name;

const stat = async name => {
  try {
    return await fsp.stat(name);
  } catch {
    return null;
  }
};

const trimSlash = name => (name.length > 1 && name.endsWith('/') ? name.slice(0, -1) : name);

// `/tests/a.js` starts at the project's root, and a full path inside it is taken as well
const toRelative = (rootFolder, item) => {
  const root = trimSlash(toPosix(rootFolder)) + '/',
    name = toPosix(item);
  return trimSlash(
    path.posix.normalize('./' + (name.startsWith(root) ? name.slice(root.length) : name))
  );
};

/**
 * What one entry of a file list names, relative to `rootFolder` with forward slashes:
 * `{files}`, `{folder}`, or `{problem}`.
 */
export const findFiles = async (rootFolder, item) => {
  if (!item) return {problem: 'an empty name'};
  const name = toRelative(rootFolder, item);
  if (name === '..' || name.startsWith('../')) return {problem: 'outside the project'};

  // a name that exists is no pattern: `tests/[id].js`
  const found = await stat(path.join(rootFolder, name));
  if (found?.isFile()) return {files: [name]};
  if (found?.isDirectory()) return {folder: name};
  if (!wildcardRe.test(name)) return {problem: 'not found'};

  const options = {cwd: rootFolder},
    files = [];
  if (!nodeModulesRe.test(name)) options.exclude = entry => nodeModulesRe.test(toPosix(entry));
  for await (const entry of fsp.glob(name, options)) {
    const file = toPosix(entry);
    if ((await stat(path.join(rootFolder, file)))?.isFile()) files.push(file);
  }
  return {files: files.sort()};
};

export default findFiles;
