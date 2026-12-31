import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import test from '../../index.js';
import {PARALLEL, PROC, runSuite} from './helpers/run-suite.js';

const FIXTURES = 'tests/cli/fixtures/stopped/',
  file = name => 'FILE: /' + FIXTURES + name;

const expected = {
  'the only failure': 'failed',
  [file('fails.js')]: 'failed',
  'ended before the stop': 'passed',
  'stopped at an assert': 'stopped',
  [file('at-an-assert.js')]: 'stopped',
  'stopped by its signal': 'stopped',
  'has a stopped test inside': 'stopped',
  [file('on-its-signal.js')]: 'stopped',
  killed: 'stopped',
  [file('killed.js')]: 'stopped',
  'ended by itself': 'passed',
  [file('ends.js')]: 'passed'
};

const marks = {'✓': 'passed', '✗': 'failed', '■ STOPPED': 'stopped'};

// an end line has the counts after the name, two spaces apart
const readTerminal = stdout => {
  const result = {};
  for (const line of stdout.split(/\r?\n/)) {
    const [, mark, text = ''] = /^ *(✓|✗|■ STOPPED) (.+?)(?:  .*)? - \d\S*$/.exec(line) || [],
      // a file's name has the system's separators
      name = text.replaceAll('\\', '/');
    if (name in expected) result[name] = marks[mark];
  }
  return result;
};

test('a test that the run stops is not shown as passed', {timeout: 60000}, async t => {
  for (const bin of [PARALLEL, PROC]) {
    const folder = await mkdtemp(join(tmpdir(), 'tape6-stopped-'));
    try {
      const {code, stdout} = await runSuite({
        bin,
        files: ['at-an-assert', 'on-its-signal', 'killed', 'ends', 'fails'].map(
          name => FIXTURES + name + '.js'
        ),
        flags: 'O',
        par: 5,
        env: {TAPE6_TAP: '', TAPE6_GRACE_TIMEOUT: '1000', READY_FOLDER: folder},
        timeout: 30000
      });
      t.equal(code, 1, bin + ': the run fails');
      t.deepEqual(readTerminal(stdout), expected, bin + ': each says how it went');
      t.notOk(stdout.includes('never started'), bin + ': a test that never ran is not shown');
    } finally {
      await rm(folder, {recursive: true, force: true});
    }
  }
});
