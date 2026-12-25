import test from '../../index.js';
import makeMessageHandler from '../../src/runners/worker-body.js';

import {RUNNERS, runSuite} from './helpers/run-suite.js';
import {byFile, countLines} from './helpers/tap-report.js';

const dir = 'tests/cli/fixtures/start-limit/',
  NEVER_LOADS = dir + 'never-loads.js',
  BLOCKS = dir + 'blocks.js',
  SLOW_START = 'tests/cli/fixtures/deadline/slow-start.js',
  PASS_B = 'tests/cli/fixtures/exit-code/passing-b.js',
  LIMIT = 2000,
  // a run past this has hung
  CAP = 20000;

const runLimited = (bin, files, flags) =>
  runSuite({
    bin,
    files,
    flags,
    par: 1,
    env: {TAPE6_WORKER_START_TIMEOUT: String(LIMIT)},
    timeout: CAP
  });

const re = new RegExp(`^not ok \\d+ No tests started in ${LIMIT}ms`);

test('a file stuck before its first test fails at the start limit', {timeout: 120000}, async t => {
  const plan = [];
  for (const runner of RUNNERS) {
    for (const file of [NEVER_LOADS, BLOCKS]) {
      // a blocked thread is the sequential runner's own
      if (file === BLOCKS && runner.inProcess) continue;
      plan.push({
        label: `${runner.label}, ${file.slice(dir.length)}`,
        file,
        pending: runLimited(runner.bin, [file, PASS_B], 'F')
      });
    }
  }
  for (const {label, file, pending} of plan) {
    const {code, stdout, killed} = await pending,
      sections = byFile(stdout);
    t.notOk(killed, `${label}: the run ends`);
    t.equal(code, 1, `${label}: exits 1`);
    t.equal(countLines(sections[file] ?? '', re), 1, `${label}: the stuck file fails once`);
    t.ok(PASS_B in sections, `${label}: the next file runs`);
    t.equal(countLines(sections[PASS_B] ?? '', /^not ok /), 0, `${label}: and passes`);
  }
});

test('under fail-once, a start limit stops the run', {timeout: 60000}, async t => {
  const plan = RUNNERS.map(runner => ({
    label: runner.label,
    pending: runLimited(runner.bin, [NEVER_LOADS, PASS_B], 'FO')
  }));
  for (const {label, pending} of plan) {
    const {code, stdout, killed} = await pending;
    t.notOk(killed, `${label}: the run ends`);
    t.equal(code, 1, `${label}: exits 1`);
    t.equal(countLines(stdout, re), 1, `${label}: reports the limit`);
    t.notOk(/passing-b\.js/.test(stdout), `${label}: the next file never starts`);
  }
});

test('a slow start leaves the file its whole deadline', {timeout: 60000}, async t => {
  const plan = RUNNERS.map(runner => ({
    label: runner.label,
    pending: runSuite({
      bin: runner.bin,
      files: [SLOW_START],
      flags: 'F',
      par: 1,
      env: {TAPE6_WORKER_TIMEOUT: '1000'},
      timeout: CAP
    })
  }));
  for (const {label, pending} of plan) {
    const {code, stdout} = await pending;
    t.equal(code, 0, `${label}: exits 0`);
    t.equal(countLines(stdout, /Terminated after/), 0, `${label}: no deadline failure`);
  }
});

// the timer once started with the load, and failed a file that needed longer than it to load
test('a worker looks for missing tests once the file has loaded', {timeout: 5000}, async t => {
  const posted = [],
    base = new URL('./fixtures/start-limit/', import.meta.url);
  let onPost;
  const reported = new Promise(resolve => (onPost = resolve)),
    handle = makeMessageHandler(msg => {
      posted.push(msg);
      if (msg.type === 'end') onPost();
    }, '20');
  await handle({
    fileName: 'loads-slowly.js',
    testName: new URL('loads-slowly.js', base).href,
    srcName: new URL('worker-src/', base).href,
    options: {}
  });
  t.equal(posted.length, 0, 'silent while the file loads');
  await reported;
  t.equal(posted.filter(msg => msg.name === 'No tests found in 20ms').length, 1, 'then it fails');
});
