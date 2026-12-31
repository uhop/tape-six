import {spawn} from 'node:child_process';
import crypto from 'node:crypto';
import {existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';
import process from 'node:process';
import {Readable} from 'node:stream';
import {fileURLToPath} from 'node:url';

import {
  FileListError,
  getGraceTimeout,
  resolvePatterns,
  resolveTests,
  runtime
} from '../utils/config.js';
import lines from '../runners/proc/lines.js';
import parse from '../runners/proc/parse-prefixed-jsonl.js';
import wrap from '../runners/proc/wrap-lines.js';
import {isForeign} from './guard.js';

const encoder = new TextEncoder();

// tests register with the tape-six that they import, and only its own runner hears of them: the
// server can be of another copy, such as a global one
const findRunner = rootFolder => {
  try {
    const index = createRequire(path.join(rootFolder, 'package.json')).resolve('tape-six'),
      runner = path.join(path.dirname(index), 'bin/tape6.js');
    if (existsSync(runner)) return runner;
  } catch {
    // the project has none
  }
  return fileURLToPath(new URL('../../bin/tape6.js', import.meta.url));
};

// the page says how to run, whatever the server's own environment says
const ownSettings = [
  'TAPE6_CONTROL',
  'TAPE6_FILTER',
  'TAPE6_FLAGS',
  'TAPE6_MIN',
  'TAPE6_PAR',
  'TAPE6_TAP',
  'TAPE6_TEST_FILE_NAME'
];

const refuse = (status, message) => Response.json({error: {message}}, {status});

const readSettings = async request => {
  let settings;
  try {
    settings = await request.json();
  } catch {
    return null;
  }
  if (!settings || typeof settings != 'object') return null;
  const {q = [], flags = '', par = 0} = settings,
    isValid =
      Array.isArray(q) &&
      q.every(entry => typeof entry == 'string') &&
      /^[a-z]*$/i.test(flags) &&
      Number.isInteger(par) &&
      par >= 0;
  return isValid ? {q, flags: String(flags), par} : null;
};

// `null` stands for the usual files, whose names may not fit in a command line
const resolveFiles = async (rootFolder, q) => {
  const usual = q.length ? await resolveTests(rootFolder, runtime.name).catch(() => []) : null,
    files = q.length
      ? await resolvePatterns(rootFolder, q)
      : await resolveTests(rootFolder, runtime.name);
  if (!files.length) return files;
  const isUsual =
    !usual || (usual.length === files.length && usual.every((name, i) => name === files[i]));
  return isUsual ? null : files;
};

// a page knows files by their names with slashes
const toPageEvent = event =>
  path.sep === path.win32.sep && event.test === 0 && event.name?.startsWith('FILE: /')
    ? {...event, name: event.name.replaceAll(path.win32.sep, path.posix.sep)}
    : event;

const isRunEnd = event => event.type === 'end' && event.test === 0 && !event.name;

/** Runs tests on the server's own runtime, one run at a time, and streams their events. */
export const createRuns = ({rootFolder}) => {
  let active = null;

  const launch = ({files, flags, par}) => {
    const prefix = crypto.randomUUID(),
      env = {...process.env, TAPE6_JSONL: 'Y', TAPE6_JSONL_PREFIX: prefix};
    for (const name of ownSettings) env[name] = '';
    const child = spawn(
        process.execPath,
        [
          ...(runtime.name === 'deno' ? ['run', '-A'] : []),
          findRunner(rootFolder),
          '--flags',
          flags,
          ...(par ? ['--par', String(par)] : []),
          // a name never reads as an option
          ...(files || []).map(name => './' + name)
        ],
        {cwd: rootFolder, env, stdio: ['ignore', 'pipe', 'pipe']}
      ),
      run = {isStopping: false};
    let timer = null;
    run.stop = () => {
      if (run.isStopping) return;
      run.isStopping = true;
      child.kill('SIGTERM');
      timer = setTimeout(() => child.kill('SIGKILL'), getGraceTimeout());
    };
    run.exited = new Promise(resolve => {
      child.on('exit', resolve);
      child.on('error', resolve);
    }).then(() => {
      clearTimeout(timer);
      run.isStopping = true; // nothing is left to stop
      active = null;
    });

    const {readable, writable} = new TransformStream(),
      writer = writable.getWriter(),
      read = stream =>
        Readable.toWeb(stream).pipeThrough(new TextDecoderStream()).pipeThrough(lines()),
      write = event => writer.write(encoder.encode(JSON.stringify(event) + '\n')),
      forward = async events => {
        for await (const event of events) {
          if (isRunEnd(event)) end = event;
          else await write(toPageEvent(event));
        }
      };
    let end = null;
    // the end goes last: what the error stream holds can come after it, and the page can ask for
    // another run as soon as it hears of the end
    Promise.all([
      run.exited,
      forward(read(child.stdout).pipeThrough(parse(prefix))),
      forward(read(child.stderr).pipeThrough(wrap('stderr')))
    ])
      .then(() => end && write(end))
      .then(() => writer.close())
      // the page is gone
      .catch(run.stop);
    return {run, readable};
  };

  return {
    async start(request) {
      if (request.method != 'POST') {
        return new Response(null, {status: 405, headers: {allow: 'POST'}});
      }
      if (isForeign(request)) {
        return refuse(403, 'Tests can be started only from the page of this server.');
      }
      const settings = await readSettings(request);
      if (!settings) {
        return refuse(
          400,
          'The body must be {"q": ["file", …], "flags": "letters", "par": number}.'
        );
      }
      let files;
      try {
        files = await resolveFiles(rootFolder, settings.q);
      } catch (error) {
        if (!(error instanceof FileListError)) throw error;
        return refuse(400, error.message);
      }
      if (files && !files.length) return refuse(400, 'No test files match.');

      // from here to the launch there is no wait but for a run that is ending
      while (active) {
        if (!active.isStopping) {
          return refuse(
            409,
            'The server is already running tests, started from another page. Try again when it ends.'
          );
        }
        await active.exited;
      }
      if (request.signal.aborted) return new Response(null, {status: 204});
      const {run, readable} = launch({...settings, files});
      active = run;
      request.signal.addEventListener('abort', run.stop);
      return new Response(readable, {
        headers: {'content-type': 'application/x-ndjson', 'cache-control': 'no-store'}
      });
    },
    async close() {
      if (!active) return;
      active.stop();
      await active.exited;
    }
  };
};
