import test from '../../index.js';

import {PARALLEL, RUNNERS, runSuite} from './helpers/run-suite.js';
import {byFile, countLines} from './helpers/tap-report.js';

const PASS_B = 'tests/cli/fixtures/exit-code/passing-b.js',
  UNRESPONSIVE = 'tests/cli/fixtures/force-kill/unresponsive.js',
  QUIET_DRAIN = 'tests/cli/fixtures/deadline/quiet-drain.js';

// A deadline caps one runaway file. However its worker stops, that file fails
// once and the files queued behind it still run. A drained worker used to
// report nothing, and its stop marks cancelled the queue: exit 1 under `# ok`.
// The deadline counts from the file's first report, so the queued file, which
// needs about 30 ms from there, has room to pass.
const DEADLINE_CASES = [
  {label: 'drains', files: [QUIET_DRAIN, PASS_B], deadline: 400},
  {label: 'is stopped as its test starts', files: [QUIET_DRAIN, PASS_B], deadline: 1, tight: true},
  {label: 'is force-killed', files: [UNRESPONSIVE, PASS_B], deadline: 400, killed: true}
];

const runDeadline = (bin, files, deadline, extra = {}) =>
  runSuite({
    bin,
    files,
    flags: 'F',
    par: 1,
    ...extra,
    env: {TAPE6_WORKER_TIMEOUT: String(deadline), TAPE6_GRACE_TIMEOUT: '300', ...extra.env}
  });

// the runs are independent, and most of each one is a deadline or a grace window
test('a worker deadline fails its own file in every mode', {timeout: 120000}, async t => {
  const plan = [];
  for (const runner of RUNNERS) {
    for (const testCase of DEADLINE_CASES) {
      if (testCase.killed && runner.inProcess) continue;
      plan.push({
        label: `${runner.label}, a file that ${testCase.label}`,
        files: testCase.files,
        deadline: testCase.deadline,
        tight: testCase.tight,
        pending: runDeadline(runner.bin, testCase.files, testCase.deadline)
      });
    }
    plan.push({
      label: `${runner.label}, failOnce`,
      files: [QUIET_DRAIN, PASS_B],
      deadline: 400,
      failOnce: true,
      pending: runDeadline(runner.bin, [QUIET_DRAIN, PASS_B], 400, {flags: 'FO'})
    });
  }
  const tty = runDeadline(PARALLEL, [QUIET_DRAIN, PASS_B], 400, {env: {TAPE6_TAP: ''}});

  for (const {label, files, deadline, tight, failOnce, pending} of plan) {
    const {code, stdout} = await pending,
      [capped, next] = files,
      sections = byFile(stdout),
      re = new RegExp(`^not ok \\d+ Terminated after ${deadline}ms`);
    t.equal(code, 1, `${label}: exits 1`);
    t.equal(countLines(sections[''], re), 0, `${label}: every deadline failure names its file`);
    t.equal(
      countLines(sections[capped] ?? '', re),
      1,
      `${label}: the deadline fails the capped file once`
    );
    t.matchString(stdout, /^# not ok$/m, `${label}: the trailer agrees with the exit code`);
    if (failOnce) {
      t.notOk(/passing-b\.js/.test(stdout), `${label}: the deadline stops the run`);
      continue;
    }
    t.ok(next in sections, `${label}: the next file still runs`);
    if (tight) {
      t.ok(countLines(sections[next] ?? '', re) <= 1, `${label}: the next file fails once at most`);
    } else {
      t.equal(countLines(sections[next] ?? '', /^not ok /), 0, `${label}: the next file passes`);
    }
  }

  t.matchString((await tty).stdout, /\bfailed: 1\b/, 'the TTY summary counts the deadline');
});
