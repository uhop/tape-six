import test from '../../index.js';

import {RUNNERS, runSuite} from './helpers/run-suite.js';

const dir = 'tests/cli/fixtures/hooks/',
  PASSING = 'tests/cli/fixtures/exit-code/passing-b.js',
  // a run past this has hung
  CAP = 15000,
  MODES = [...RUNNERS, {label: 'direct', bin: null}];

const CASES = [
  {file: 'before-all.js', hook: 'beforeAll', ran: [], notRun: ['first', 'second']},
  {file: 'before-each.js', hook: 'beforeEach', ran: ['second'], notRun: ['first']},
  {file: 'after-each.js', hook: 'afterEach of "first"', ran: ['first', 'second'], notRun: []},
  {file: 'after-all.js', hook: 'afterAll', ran: ['first', 'second'], notRun: []},
  {file: 'embedded.js', hook: 'beforeAll', ran: ['outer goes on', 'second'], notRun: ['first']}
];

const isIn = (stdout, name) =>
  new RegExp('^ok \\d+ ' + name + (/ /.test(name) ? '' : ' ran') + '\\b', 'm').test(stdout);

// a hook's error escaped the run: the file lost its other tests, tape6-seq its other files,
// and the report its summary
test('an error in a hook fails what the hook serves', {timeout: 120000}, async t => {
  const plan = MODES.flatMap(mode =>
    CASES.map(testCase => ({
      ...testCase,
      isDirect: !mode.bin,
      label: `${mode.label}, ${testCase.file}`,
      pending: runSuite({
        bin: mode.bin,
        files: mode.bin ? [dir + testCase.file, PASSING] : [dir + testCase.file],
        flags: '',
        par: 1,
        timeout: CAP
      })
    }))
  );
  for (const {label, isDirect, hook, ran, notRun, pending} of plan) {
    const {code, stdout, killed} = await pending;
    t.notOk(killed, label + ': ends');
    t.equal(code, 1, label + ': exits 1');
    t.deepEqual(
      stdout.match(/^not ok \d+ .*?(?= # time)/gm)?.map(line => line.replace(/^not ok \d+ /, '')),
      [`UNEXPECTED EXCEPTION in ${hook}: Error: broken hook`],
      label + ': one failure, which names the hook'
    );
    for (const name of ran) t.ok(isIn(stdout, name), `${label}: runs "${name}"`);
    for (const name of notRun) t.notOk(isIn(stdout, name), `${label}: does not run "${name}"`);
    t.matchString(stdout, /MARK cleaned up/, label + ': cleans up');
    if (!isDirect)
      t.matchString(stdout, /# finish: .*passing-b\.js/, label + ': runs the next file');
    t.matchString(stdout, /^# not ok$/m, label + ': ends with the summary');
  }
});

test('fail-once stops at an error in a hook', {timeout: 60000}, async t => {
  const plan = MODES.map(mode => ({
    label: mode.label,
    pending: runSuite({
      bin: mode.bin,
      files: [dir + 'before-each.js'],
      flags: 'O',
      par: 1,
      timeout: CAP
    })
  }));
  for (const {label, pending} of plan) {
    const {code, stdout, killed} = await pending;
    t.notOk(killed, label + ': ends');
    t.equal(code, 1, label + ': exits 1');
    t.notOk(isIn(stdout, 'second'), label + ': runs no other test');
    t.matchString(stdout, /^# not ok$/m, label + ': ends with the summary');
  }
});
