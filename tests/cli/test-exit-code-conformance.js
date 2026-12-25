import {join} from 'node:path';

import test from '../../index.js';

import {PARALLEL, PROC, RUNNERS, SEQUENTIAL, root, run, runSuite} from './helpers/run-suite.js';

const dir = 'tests/cli/fixtures/exit-code/',
  PASS_A = dir + 'passing-a.js',
  PASS_B = dir + 'passing-b.js',
  FAILING = dir + 'failing.js',
  FAILS_THEN_PASSES = dir + 'fails-then-passes.js',
  BAIL_OUT = dir + 'bail-out.js',
  LOAD_ERROR = dir + 'load-error.js',
  NO_TESTS = dir + 'no-tests.js',
  TIMED_OUT = dir + 'timed-out.js',
  NO_MATCH = 'tests/cli/fixtures/no-such-dir/test-*.js',
  NO_FILES_DIR = join(root, 'tests/cli/fixtures/no-files'),
  UNRESPONSIVE = 'tests/cli/fixtures/force-kill/unresponsive.js';

// Every mode a failing suite can be run in. `parallel + failOnce` is where the
// exit code has actually been wrong — twice (1.16.0, 1.16.3) — and the rest are
// the neighbours that stayed correct while it was broken, which is exactly why
// they belong here: they are what made the fault look like a non-issue.
const FAILING_CASES = [
  {label: 'parallel, no failOnce', bin: PARALLEL, files: [FAILING, PASS_B], flags: 'F', par: 2},
  {label: 'parallel, failOnce', bin: PARALLEL, files: [FAILING, PASS_B], flags: 'FO', par: 2},
  {label: 'single worker, failOnce', bin: PARALLEL, files: [FAILING, PASS_B], flags: 'FO', par: 1},
  {label: 'lone failing file, failOnce', bin: PARALLEL, files: [FAILING], flags: 'FO', par: 2},
  {label: 'bail-out', bin: PARALLEL, files: [BAIL_OUT, PASS_B], flags: 'FO', par: 2},
  {
    label: 'file that fails to load',
    bin: PARALLEL,
    files: [LOAD_ERROR, PASS_B],
    flags: 'FO',
    par: 2
  },
  {
    label: 'sequential runner, failOnce',
    bin: SEQUENTIAL,
    files: [FAILING, PASS_B],
    flags: 'FO',
    par: 1
  },
  // the cell that was actually wrong: a sibling that outlives the drain window
  // has to be force-killed, and the kill used to end the run without a verdict
  {
    label: 'force-killed sibling, failOnce',
    bin: PARALLEL,
    files: [UNRESPONSIVE, FAILING],
    flags: 'FO',
    par: 2,
    env: {TAPE6_GRACE_TIMEOUT: '300'}
  },
  {label: 'proc runner, no failOnce', bin: PROC, files: [FAILING, PASS_B], flags: 'F', par: 2},
  {label: 'proc runner, failOnce', bin: PROC, files: [FAILING, PASS_B], flags: 'FO', par: 2},
  {label: 'proc runner, bail-out', bin: PROC, files: [BAIL_OUT, PASS_B], flags: 'FO', par: 2},
  {
    label: 'proc runner, file that fails to load',
    bin: PROC,
    files: [LOAD_ERROR, PASS_B],
    flags: 'FO',
    par: 2
  },
  {
    label: 'proc runner, force-killed sibling, failOnce',
    bin: PROC,
    files: [UNRESPONSIVE, FAILING],
    flags: 'FO',
    par: 2,
    env: {TAPE6_GRACE_TIMEOUT: '300'}
  }
];

// The other direction, and not a formality: the belt-and-braces exit guard
// added in 1.16.3 (`worker.stopRequested || …`) fails the run on a signal
// rather than a count, so an over-firing stop would turn every green suite red
// and only these cases would notice.
const PASSING_CASES = [
  {label: 'parallel, failOnce', bin: PARALLEL, files: [PASS_A, PASS_B], flags: 'FO', par: 2},
  {label: 'parallel, no failOnce', bin: PARALLEL, files: [PASS_A, PASS_B], flags: 'F', par: 1},
  {
    label: 'sequential runner, failOnce',
    bin: SEQUENTIAL,
    files: [PASS_A, PASS_B],
    flags: 'FO',
    par: 1
  },
  {label: 'proc runner, failOnce', bin: PROC, files: [PASS_A, PASS_B], flags: 'FO', par: 2}
];

// Runs a test file directly, with no runner in front of it — a third surface
// the matrix above cannot reach, since it has no EventServer and computes its
// verdict in index.js.
const runFile = async file => {
  const isDeno = typeof Deno == 'object',
    cmd = isDeno ? Deno.execPath() : process.execPath,
    args = isDeno ? ['run', '-A', file] : [file],
    env = {...process.env};
  for (const key of Object.keys(env)) {
    if (key.startsWith('TAPE6_')) delete env[key];
  }
  Object.assign(env, {NO_COLOR: '1', TAPE6_TAP: '1'});
  const result = await run(cmd, args, {cwd: root, env}).catch(error => error);
  return {code: result.code === undefined ? 0 : result.code, stdout: result.stdout || ''};
};

// A bail-out aborts the run without failing an assertion, so every verdict
// computed from `failed` alone read it as success: exit 0 with `# ok` under the
// runners, and exit 0 with a green summary on a direct run.
test('a bail-out is reported as a failed run everywhere', {timeout: 30000}, async t => {
  const viaRunner = await runSuite({bin: PARALLEL, files: [BAIL_OUT], flags: '', par: 2});
  t.equal(viaRunner.code, 1, 'the runner exits 1');
  t.matchString(viaRunner.stdout, /^Bail out!/m, 'the bail-out line is emitted');
  t.matchString(viaRunner.stdout, /^# not ok$/m, 'the TAP trailer agrees with the exit code');
  t.notOk(/^# ok$/m.test(viaRunner.stdout), 'and does not also claim ok');

  // the TTY reporter carries per-test verdicts, and failure-only mode decides
  // what to print from the same flag — so a green bail-out was also an invisible one
  const tty = await runSuite({
    bin: PARALLEL,
    files: [BAIL_OUT],
    flags: 'F',
    par: 2,
    env: {TAPE6_TAP: ''}
  });
  t.matchString(tty.stdout, /✗ bails out/, 'the aborted test renders as failed under failure-only');

  const direct = await runFile(BAIL_OUT);
  t.equal(direct.code, 1, 'a directly-run file exits 1 too');
});

test('a failing suite exits 1 in every mode', {timeout: 60000}, async t => {
  for (const testCase of FAILING_CASES) {
    const {code, stdout} = await runSuite(testCase);
    t.equal(code, 1, `${testCase.label}: exits 1`);
    // the 1.16.3 symptom was exit 0 *and* zero output; a run that fails
    // silently is still broken, so assert the report survived the verdict
    t.ok(stdout.trim().length > 0, `${testCase.label}: reports something`);
  }
});

test('a passing suite exits 0 in every mode', {timeout: 60000}, async t => {
  for (const testCase of PASSING_CASES) {
    const {code, stdout} = await runSuite(testCase);
    t.equal(code, 0, `${testCase.label}: exits 0`);
    t.matchString(stdout, /^# tests \d+$/m, `${testCase.label}: reports a summary`);
  }
});

// a runner printed the error and exited 0
test('an error inside a runner exits 1', {timeout: 60000}, async t => {
  for (const runner of RUNNERS) {
    const {code, stdout, stderr} = await runSuite({
      bin: 'tests/cli/fixtures/internal-error/run.js',
      files: [PASS_A],
      flags: 'FO',
      par: 1,
      env: {RUNNER_BIN: runner.bin}
    });
    t.equal(code, 1, `${runner.label}: exits 1`);
    t.matchString(stdout + stderr, /broken reporter/, `${runner.label}: says why`);
  }
});

// tape6-proc passed such a file with `tests: 0` while the worker runners failed it
test('a file that declares no tests fails under every runner', {timeout: 60000}, async t => {
  for (const runner of RUNNERS) {
    const {code, stdout} = await runSuite({
      bin: runner.bin,
      files: [NO_TESTS],
      flags: 'FO',
      par: 1,
      env: {TAPE6_WORKER_START_TIMEOUT: '1000'}
    });
    t.equal(code, 1, `${runner.label}: exits 1`);
    t.matchString(stdout, /No tests (found|started)/, `${runner.label}: says why`);
  }
});

// a test past its `timeout` passed with only a comment, which failure-only mode hid
test('a test past its timeout fails everywhere', {timeout: 60000}, async t => {
  for (const runner of RUNNERS) {
    for (const flags of ['F', 'FO']) {
      const label = `${runner.label}, ${flags}`,
        {code, stdout} = await runSuite({
          bin: runner.bin,
          files: [TIMED_OUT],
          flags,
          par: 1,
          env: {TAPE6_TAP: ''}
        });
      t.equal(code, 1, `${label}: exits 1`);
      t.matchString(stdout, /Timed out after 100ms/, `${label}: shows the failure`);
    }
  }

  const direct = await runFile(TIMED_OUT);
  t.equal(direct.code, 1, 'a directly-run file exits 1 too');
  t.matchString(direct.stdout, /^not ok \d+ Timed out after 100ms/m, 'and reports the failure');
});

// a bare "No files found." named neither the patterns nor where they came from
test('a run that matches no files names its patterns', {timeout: 60000}, async t => {
  for (const runner of RUNNERS) {
    const fromCli = await runSuite({bin: runner.bin, files: [NO_MATCH], flags: 'FO', par: 1});
    t.equal(fromCli.code, 1, `${runner.label}, command line: exits 1`);
    t.matchString(fromCli.stdout, /^No files found\.$/m, `${runner.label}, command line: says so`);
    t.matchString(
      fromCli.stdout,
      /^Patterns from the command line:\r?\n {2}tests\/cli\/fixtures\/no-such-dir\/test-\*\.js$/m,
      `${runner.label}, command line: names the pattern and its source`
    );
    t.notOk(/with its quotes/.test(fromCli.stdout), `${runner.label}: no hint without quotes`);

    const quoted = await runSuite({bin: runner.bin, files: [`'${PASS_A}'`], flags: 'FO', par: 1});
    t.equal(quoted.code, 1, `${runner.label}, quoted: exits 1`);
    t.matchString(
      quoted.stdout,
      /^ {2}'tests\/cli\/fixtures\/exit-code\/passing-a\.js' \(arrived with its quotes\)$/m,
      `${runner.label}, quoted: marks the pattern`
    );
    t.matchString(
      quoted.stdout,
      /escaped double quotes: \\"tests\/cli\/fixtures\/exit-code\/passing-a\.js\\"/,
      `${runner.label}, quoted: shows the npm script form`
    );

    const fromConfig = await runSuite({
      bin: runner.bin,
      files: [],
      flags: 'FO',
      par: 1,
      cwd: NO_FILES_DIR
    });
    t.equal(fromConfig.code, 1, `${runner.label}, configured: exits 1`);
    t.matchString(
      fromConfig.stdout,
      /^Patterns from tape6\.json:\r?\n {2}\/nothing-here\/test-\*\.js$/m,
      `${runner.label}, configured: names the pattern and its source`
    );
  }
});

// The sequential runner's tests report straight to the run's reporter, so its
// own fail-once flag is the one that stops the run. The TAP reporter was built
// without it, and a failing run went on to the next file, still exiting 1.
test('fail-once stops the queued files under every reporter', {timeout: 60000}, async t => {
  const reporters = [
      {label: 'TAP', env: {TAPE6_TAP: '1'}},
      {label: 'TTY', env: {TAPE6_TAP: ''}}
    ],
    plan = RUNNERS.flatMap(runner =>
      reporters.map(reporter => ({
        label: `${runner.label}, ${reporter.label}`,
        pending: runSuite({
          bin: runner.bin,
          files: [FAILING, PASS_B],
          flags: 'O',
          par: 1,
          env: reporter.env
        })
      }))
    );
  for (const {label, pending} of plan) {
    const {code, stdout} = await pending;
    t.equal(code, 1, `${label}: exits 1`);
    t.notOk(/passing[- ]b/i.test(stdout), `${label}: the queued file does not run`);
  }
});

// a directly-run file builds its own reporter, and the TAP one was built without fail-once
test('fail-once stops a directly-run file under every reporter', {timeout: 60000}, async t => {
  for (const reporter of [
    {label: 'TAP', env: {TAPE6_TAP: '1'}},
    {label: 'TTY', env: {TAPE6_TAP: ''}},
    {label: 'JSONL', env: {TAPE6_TAP: '', TAPE6_JSONL: '1'}},
    {label: 'MIN', env: {TAPE6_TAP: '', TAPE6_MIN: '1'}}
  ]) {
    const {code, stdout} = await runSuite({
      files: [FAILS_THEN_PASSES],
      flags: 'O',
      par: 1,
      env: reporter.env
    });
    t.equal(code, 1, `${reporter.label}: exits 1`);
    t.notOk(/after the failure/.test(stdout), `${reporter.label}: the next test does not run`);
  }
});
