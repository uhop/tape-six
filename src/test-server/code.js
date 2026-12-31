import {execFile} from 'node:child_process';
import crypto from 'node:crypto';
import {promises as fsp} from 'node:fs';
import path from 'node:path';
import {promisify} from 'node:util';

const run = promisify(execFile),
  // file names of a large project
  maxBuffer = 64 * 1024 * 1024,
  // files read at once
  batchSize = 64;

const listByGit = async rootFolder => {
  const list = async (...args) => {
    const {stdout} = await run('git', ['ls-files', '-z', ...args], {cwd: rootFolder, maxBuffer});
    return stdout.split('\0').filter(name => name);
  };
  // Git lists new files, but not those of submodules
  const [known, added] = await Promise.all([
    list('--cached', '--recurse-submodules'),
    list('--others', '--exclude-standard')
  ]);
  return [...known, ...added];
};

const listByHand = async (rootFolder, folder = '') => {
  const names = [];
  for (const entry of await fsp.readdir(path.join(rootFolder, folder), {withFileTypes: true})) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const name = path.posix.join(folder, entry.name);
    if (entry.isDirectory()) names.push(...(await listByHand(rootFolder, name)));
    else names.push(name);
  }
  return names;
};

/**
 * A hash of the project's files as they are now, uncommitted changes included: those that Git knows
 * or could add, or without Git all but `node_modules` and hidden ones.
 */
export const createCodeHash = rootFolder => {
  // by name; a file is read again when its time or its size changes
  let known = new Map();

  const hashFile = async name => {
    const file = path.join(rootFolder, name);
    try {
      const {mtimeMs, size} = await fsp.stat(file),
        stamp = mtimeMs + '\t' + size,
        last = known.get(name);
      if (last?.stamp === stamp) return last;
      const hash = crypto.createHash('sha256').update(await fsp.readFile(file));
      return {stamp, hash: hash.digest('hex')};
    } catch {
      // deleted and not committed, or no file
      return null;
    }
  };

  return async () => {
    const names = [
        ...new Set(await listByGit(rootFolder).catch(() => listByHand(rootFolder)))
      ].sort(),
      next = new Map(),
      total = crypto.createHash('sha256');
    for (let i = 0; i < names.length; i += batchSize) {
      const batch = names.slice(i, i + batchSize),
        results = await Promise.all(batch.map(hashFile));
      results.forEach((result, j) => {
        if (!result) return;
        next.set(batch[j], result);
        total.update(batch[j] + '\t' + result.hash + '\n');
      });
    }
    known = next;
    return total.digest('hex').slice(0, 16);
  };
};
