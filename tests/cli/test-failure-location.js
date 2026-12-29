import {readFileSync} from 'node:fs';
import {join} from 'node:path';

import test from '../../index.js';

import {RUNNERS, root, runSuite} from './helpers/run-suite.js';

const FIXTURE = 'tests/cli/fixtures/location/failures.js',
  source = readFileSync(join(root, FIXTURE), 'utf8').split(/\r?\n/);

// the test's name to the `at:` of its failure
const getLocations = stdout => {
  const locations = {};
  let name = '';
  for (const line of stdout.split(/\r?\n/)) {
    if (line.startsWith('# start: ')) name = line.slice(9);
    if (line.startsWith('not ok ')) locations[name] = '';
    // Bun on Windows spells its frames with backslashes
    if (line.startsWith('  at: ')) locations[name] = line.slice(6).replace(/\\/g, '/');
  }
  return locations;
};

const NAMES = [
  'one expression',
  'native caller',
  'thrown string',
  'time limit',
  'time limit of a promise',
  'declared by a native caller',
  'nested expression',
  'nested time limit',
  'inner expression'
];

test("a failure is located in the user's file, at the test's declaration if nowhere closer", async t => {
  for (const {label, bin} of [{label: 'direct run'}, ...RUNNERS]) {
    const {code, stdout} = await runSuite({bin, files: [FIXTURE], flags: 'F', par: 1}),
      locations = getLocations(stdout);
    t.equal(code, 1, label + ': the run fails');
    for (const name of NAMES) {
      const line = source.findIndex(text => text.includes("'" + name + "'")) + 1;
      t.matchString(
        locations[name] || '(none)',
        new RegExp('location/failures\\.js:' + line + ':\\d+\\)?"?$'),
        label + ': ' + name
      );
    }
  }
});
