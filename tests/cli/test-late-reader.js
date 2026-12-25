import {spawn} from 'node:child_process';

import test from '../../index.js';

import {SEQUENTIAL, suiteCommand} from './helpers/run-suite.js';

const file = 'tests/cli/fixtures/abandon/long-report.js',
  ASSERTS = 4000,
  ASSERTION = /assertion \d+ of a long report/g,
  READER_DELAY = 1000,
  // a run past this has hung
  CAP = 20000;

// Reads nothing until the child exits, or until READER_DELAY after its report begins:
// a child that exits before its report is out leaves only what the pipe holds.
const readLate = (bin, env) =>
  new Promise((resolve, reject) => {
    const {cmd, args, options} = suiteCommand({bin, files: [file], flags: '', par: 1, env}),
      child = spawn(cmd, args, {...options, stdio: ['ignore', 'pipe', 'pipe']}),
      cap = setTimeout(() => child.kill('SIGKILL'), CAP);
    let stdout = '',
      stderr = '',
      delay = null,
      isReading = false;
    const read = () => {
      if (isReading) return;
      isReading = true;
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', chunk => (stdout += chunk));
    };
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', chunk => {
      stderr += chunk;
      if (/MARK beforeAll/.test(stderr)) delay ??= setTimeout(read, READER_DELAY);
    });
    child.on('error', reject);
    child.on('exit', read);
    child.on('close', (code, signal) => {
      clearTimeout(cap);
      clearTimeout(delay);
      resolve({code, signal, stdout});
    });
  });

const REPORTERS = [
  {label: 'TAP', env: {}, end: /# fail {2}1\b/},
  {label: 'TAP in color', env: {NO_COLOR: ''}, end: /# fail {2}1\b/},
  {label: 'JSONL', env: {TAPE6_TAP: '', TAPE6_JSONL: '1'}, end: /"type":"end","test":0,/},
  {label: 'TTY', env: {TAPE6_TAP: ''}, end: /failed: 1\b/}
];

const MODES = [
  {label: 'direct', bin: null},
  {label: 'sequential', bin: SEQUENTIAL}
].flatMap(({label, bin}) =>
  REPORTERS.map(reporter => ({...reporter, label: label + ', ' + reporter.label, bin}))
);

test('a late reader gets the whole report of an abandoned test', {timeout: 60000}, async t => {
  const results = await Promise.all(
    MODES.map(async mode => ({...mode, ...(await readLate(mode.bin, mode.env))}))
  );
  for (const {label, end, code, signal, stdout} of results) {
    t.equal(signal, null, label + ': ends');
    t.equal(code, 1, label + ': exits 1');
    t.equal(stdout.match(ASSERTION)?.length, ASSERTS, label + ': delivers every assertion');
    t.ok(end.test(stdout), label + ': delivers the end of the report');
  }
});
