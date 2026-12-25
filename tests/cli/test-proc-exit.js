import {spawn} from 'node:child_process';
import {existsSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import process from 'node:process';
import {fileURLToPath} from 'node:url';

import test from '../../index.js';

import {PROC, runSuite} from './helpers/run-suite.js';

const root = fileURLToPath(new URL('../../', import.meta.url)),
  dir = 'tests/cli/fixtures/proc/';

const runtimeArgs = process.versions.deno ? ['run', '-A'] : process.versions.bun ? ['run'] : [];
// Deno children don't inherit the parent's permissions
const childArgs = process.versions.deno ? ['-r', '-A'] : [];

// the nested runner must not inherit this worker's TAPE6_* settings
const cleanEnv = () =>
  Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('TAPE6_')));

const runProc = (files, extraEnv) =>
  new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [...runtimeArgs, path.join(root, 'bin/tape6-proc.js'), ...childArgs, '--par', '2', ...files],
      {cwd: root, env: {...cleanEnv(), ...extraEnv}, stdio: ['ignore', 'pipe', 'pipe']}
    );
    let output = '';
    child.stdout.on('data', chunk => (output += chunk));
    child.stderr.on('data', chunk => (output += chunk));
    child.on('error', reject);
    child.on('close', code => resolve({code, output: output.replace(/\x1b\[[0-9;]*m/g, '')}));
  });

// drives one file as tape6-proc does: `terminate` once its first assert is out, then EOF
const runChild = (file, extraEnv) =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [...runtimeArgs, path.join(root, file)], {
      cwd: root,
      env: {
        ...cleanEnv(),
        TAPE6_CONTROL: 'Y',
        TAPE6_JSONL: 'Y',
        TAPE6_GRACE_TIMEOUT: '300',
        ...extraEnv
      },
      stdio: ['pipe', 'pipe', 'pipe']
    });
    let output = '',
      sent = false;
    child.stdin.on('error', () => {});
    child.stdout.on('data', chunk => {
      output += chunk;
      if (!sent && output.includes('started')) {
        sent = true;
        child.stdin.end('terminate\n');
      }
    });
    child.stderr.on('data', chunk => (output += chunk));
    child.on('error', reject);
    child.on('close', code => resolve({code, output}));
  });

test('a crash queued behind a failing file keeps the run failed', {timeout: 30_000}, async t => {
  const tempDir = mkdtempSync(path.join(tmpdir(), 'tape6-proc-'));
  try {
    const {code, output} = await runProc([dir + 'fail-and-hold.js', dir + 'crash-in-test.js'], {
      CRASH_MARKER: path.join(tempDir, 'failed')
    });
    t.equal(code, 1, 'exit status');
    t.matchString(output, /tests: \d+, asserts: \d+, passed: \d+, failed: 2\b/, 'summary');
  } finally {
    rmSync(tempDir, {recursive: true, force: true});
  }
});

test('a worker that exits 0 at its deadline fails the run', {timeout: 30_000}, async t => {
  const {code, output} = await runProc([dir + 'exit-on-stop.js'], {
    TAPE6_WORKER_TIMEOUT: '300'
  });
  t.equal(code, 1, 'exit status');
  t.matchString(output, /Terminated after 300ms/, 'failure');
  t.matchString(output, /tests: \d+, asserts: \d+, passed: \d+, failed: 1\b/, 'summary');
});

test('a worker that exits 0 with a test open fails the run', {timeout: 30_000}, async t => {
  const {code, output} = await runProc([dir + 'exit-mid-test.js']);
  t.equal(code, 1, 'exit status');
  t.matchString(output, /process has failed, exited mid-test/, 'failure');
  t.matchString(output, /tests: \d+, asserts: \d+, passed: \d+, failed: 1\b/, 'summary');
});

// The failure a crashed child leaves raises the fail-once stop while its task is
// still registered, and the stop armed a grace kill for a process already gone:
// the run then waited out the whole grace window before it could exit.
test('a crash under fail-once does not wait out the grace window', {timeout: 30_000}, async t => {
  const start = performance.now(),
    {code} = await runProc(['tests/cli/fixtures/exit-code/load-error.js'], {
      TAPE6_FLAGS: 'FO',
      TAPE6_GRACE_TIMEOUT: '10000'
    });
  t.equal(code, 1, 'exit status');
  t.ok(performance.now() - start < 5000, 'the run ends without waiting for the grace kill');
});

test('a child its watchdog forces out exits non-zero', {timeout: 30_000}, async t => {
  const {code} = await runChild(dir + 'hung.js');
  t.equal(code, 1, 'exit status');
});

const PASSING = 'tests/cli/fixtures/exit-code/passing-b.js';

// one SIGTERM was the whole force-kill: a file that handles it went on, and held the run open
test('a stuck file that ignores SIGTERM is killed', {timeout: 60_000}, async t => {
  const plan = Object.entries({
    'ignores-sigterm-at-load.js': /^not ok \d+ No tests started in 2000ms/m,
    'ignores-sigterm-in-test.js': /^not ok \d+ Terminated after 1000ms/m
  }).map(([file, failure]) => ({
    file,
    failure,
    pending: runSuite({
      bin: PROC,
      files: [dir + file, PASSING],
      flags: '',
      par: 1,
      env: {
        TAPE6_WORKER_START_TIMEOUT: '2000',
        TAPE6_WORKER_TIMEOUT: '1000',
        TAPE6_GRACE_TIMEOUT: '300'
      },
      // a run past this has hung
      timeout: 20_000
    })
  }));
  for (const {file, failure, pending} of plan) {
    const {code, stdout, killed} = await pending;
    t.notOk(killed, file + ': the run ends');
    t.equal(code, 1, file + ': exits 1');
    t.equal(stdout.match(/^not ok /gm)?.length, 1, file + ': one failure');
    t.ok(failure.test(stdout), file + ': the limit is what failed');
    t.ok(/# finish: .*passing-b\.js/.test(stdout), file + ': the next file runs');
  }
});

test('a stuck file can clean up on SIGTERM', {timeout: 30_000}, async t => {
  const tempDir = mkdtempSync(path.join(tmpdir(), 'tape6-proc-')),
    marker = path.join(tempDir, 'cleaned-up'),
    start = performance.now();
  try {
    const {code} = await runProc([dir + 'cleans-up-on-sigterm.js'], {
      TAPE6_WORKER_START_TIMEOUT: '1000',
      TAPE6_GRACE_TIMEOUT: '15000',
      CLEANUP_MARKER: marker
    });
    t.equal(code, 1, 'exit status');
    t.ok(performance.now() - start < 10000, 'the run does not wait for the second signal');
    // Windows has no SIGTERM: a kill ends the process at once
    if (process.platform !== 'win32') t.ok(existsSync(marker), 'the cleanup ran');
  } finally {
    rmSync(tempDir, {recursive: true, force: true});
  }
});
