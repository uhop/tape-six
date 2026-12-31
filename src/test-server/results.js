import crypto from 'node:crypto';
import {promises as fsp} from 'node:fs';
import path from 'node:path';

import {createCodeHash} from './code.js';
import {isForeign} from './guard.js';

const environmentRe = /^[a-z0-9]+(?:-[a-z0-9]+)+$/;

const refuse = (status, message) => Response.json({error: {message}}, {status});

const isText = value => typeof value == 'string';

const texts = ['name', 'version', 'system', 'code'],
  // of the computer, which a browser can't tell
  details = ['arch', 'host', 'about'],
  numbers = ['tests', 'asserts', 'failed', 'skipped', 'todo'];

const isResult = value =>
  Boolean(value) &&
  texts.every(name => isText(value[name])) &&
  details.every(name => value[name] === undefined || isText(value[name])) &&
  ['passed', 'failed'].includes(value.state) &&
  numbers.every(name => Number.isInteger(value.counts?.[name])) &&
  (value.time === null || typeof value.time == 'number') &&
  Array.isArray(value.events);

// a relative name with slashes, as the lists of files spell it
const isInside = file =>
  file !== '.' &&
  !file.startsWith('/') &&
  !file.startsWith('../') &&
  path.posix.normalize(file) === file;

const readPath = url => {
  try {
    return new URL(url).pathname.split('/').slice(2).map(decodeURIComponent);
  } catch {
    // a wrong escape
    return ['', ''];
  }
};

const readJson = async file => {
  try {
    return JSON.parse(await fsp.readFile(file, 'utf8'));
  } catch {
    // missing, or half-written by a server that was stopped
    return null;
  }
};

const readFolder = async folder => {
  try {
    return await fsp.readdir(folder);
  } catch {
    return [];
  }
};

/**
 * Keeps the latest result of each test file in each environment, such as `firefox-linux`, in the
 * project's cache: `HASH.json` has its summary, and `HASH.events.json` what the file reported.
 */
export const createResults = ({rootFolder}) => {
  const root = path.join(rootFolder, 'node_modules', '.cache', 'tape6', 'results'),
    getCode = createCodeHash(rootFolder),
    // a name can be longer than a file system takes
    getBase = (environment, file) =>
      path.join(root, environment, crypto.createHash('sha256').update(file).digest('hex'));

  const write = async (file, value) => {
    const draft = file + '.' + crypto.randomUUID();
    await fsp.writeFile(draft, JSON.stringify(value));
    await fsp.rename(draft, file);
  };

  const exists = file =>
    fsp.access(path.join(rootFolder, file)).then(
      () => true,
      () => false
    );

  const list = async () => {
    const results = [];
    for (const environment of await readFolder(root)) {
      const names = await readFolder(path.join(root, environment)),
        found = await Promise.all(
          names
            .filter(name => /^[0-9a-f]+\.json$/.test(name))
            .map(name => readJson(path.join(root, environment, name)))
        );
      for (const result of found) if (result) results.push({environment, ...result});
    }
    // a test that was renamed or is on another branch has no line
    const files = new Map();
    for (const {file} of results) if (!files.has(file)) files.set(file, exists(file));
    for (const [file, answer] of files) files.set(file, await answer);
    return results.filter(({file}) => files.get(file));
  };

  const store = async (environment, file, request) => {
    let result;
    try {
      result = await request.json();
    } catch {
      result = null;
    }
    if (!isResult(result)) return refuse(400, 'The body is not the result of a test file.');
    if (!(await exists(file))) return refuse(404, 'The project has no file ' + file + '.');
    const {name, version, system, arch, host, about, state, counts, time, code, events} = result,
      base = getBase(environment, file),
      date = new Date().toISOString();
    await fsp.mkdir(path.dirname(base), {recursive: true});
    await write(base + '.events.json', events);
    await write(base + '.json', {
      ...{file, name, version, system, arch, host, about},
      ...{state, counts, time, date, code}
    });
    return new Response(null, {status: 204});
  };

  return {
    getCode,
    /** `/--results`, `/--results/ENVIRONMENT`, or `/--results/ENVIRONMENT/FILE`. */
    async handle(request) {
      const [environment, file, ...rest] = readPath(request.url),
        isRead = request.method == 'GET' || request.method == 'HEAD',
        isKnown =
          !rest.length &&
          (environment === undefined || environmentRe.test(environment)) &&
          (file === undefined || isInside(file));
      if (!isKnown) return refuse(404, 'There is no such result.');
      if (!isRead && isForeign(request)) {
        return refuse(403, 'Results can be changed only from the page of this server.');
      }
      if (environment === undefined && isRead) {
        const [code, results] = await Promise.all([getCode(), list()]);
        return Response.json({code, results});
      }
      if (file && isRead) {
        const events = await readJson(getBase(environment, file) + '.events.json');
        return events ? Response.json(events) : refuse(404, 'There is no such result.');
      }
      if (file && request.method == 'PUT') return store(environment, file, request);
      if (environment !== undefined && file === undefined && request.method == 'DELETE') {
        await fsp.rm(path.join(root, environment), {recursive: true, force: true});
        return new Response(null, {status: 204});
      }
      const allow = file ? 'GET, HEAD, PUT' : environment ? 'DELETE' : 'GET, HEAD';
      return new Response(null, {status: 405, headers: {allow}});
    }
  };
};
