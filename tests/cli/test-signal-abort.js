import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import test from '../../index.js';
import {PARALLEL, PROC, RUNNERS, runSuite} from './helpers/run-suite.js';

const FIXTURES = 'tests/cli/fixtures/signal/',
  DIRECT = {label: 'direct run', bin: undefined};

const failures = stdout => stdout.split(/\r?\n/).filter(line => line.startsWith('not ok'));

test('a test stopped by the failure of another file is not a failure', async t => {
  for (const bin of [PARALLEL, PROC]) {
    const folder = await mkdtemp(join(tmpdir(), 'tape6-signal-'));
    try {
      const {code, stdout} = await runSuite({
        bin,
        files: [FIXTURES + 'fails-once-the-other-waits.js', FIXTURES + 'waits-on-its-signal.js'],
        flags: 'O',
        par: 2,
        env: {SIGNAL_MARKER: join(folder, 'waiting')},
        timeout: 90000
      });
      t.equal(code, 1, bin + ': the run fails');
      const failed = failures(stdout);
      t.equal(failed.length, 1, bin + ': one failure');
      t.matchString(failed[0], /the only real failure/, bin + ': the real one');
      t.matchString(stdout, /^# Stop tests: AbortError/m, bin + ': the report says it was stopped');
    } finally {
      await rm(folder, {recursive: true, force: true});
    }
  }
});

test('a test past its time limit fails once', async t => {
  for (const {label, bin} of [...RUNNERS, DIRECT]) {
    const {code, stdout} = await runSuite({
      bin,
      files: [FIXTURES + 'runs-out-of-time.js'],
      flags: '',
      par: 1,
      timeout: 60000
    });
    t.equal(code, 1, label + ': the run fails');
    const failed = failures(stdout);
    t.equal(failed.length, 3, label + ': one failure for each test');
    t.ok(
      failed.every(line => line.includes('Timed out after 100ms')),
      label + ': each is the time limit'
    );
  }
});

test('an error that is not the abort still fails', async t => {
  for (const {label, bin} of [...RUNNERS, DIRECT]) {
    const {code, stdout} = await runSuite({
      bin,
      files: [FIXTURES + 'real-errors.js'],
      flags: '',
      par: 1,
      timeout: 60000
    });
    t.equal(code, 1, label + ': the run fails');
    t.matchString(stdout, /^not ok .*the cleanup broke/m, label + ': an error of the cleanup');
    t.matchString(
      stdout,
      /^not ok .*UNEXPECTED EXCEPTION: AbortError/m,
      label + ': an abort of its own'
    );
  }
});
