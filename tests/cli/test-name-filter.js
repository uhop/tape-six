import test from '../../index.js';

import {RUNNERS, runSuite} from './helpers/run-suite.js';

const DIR = 'tests/cli/fixtures/filter/',
  FIRST = DIR + 'first.js',
  SECOND = DIR + 'second.js';

const direct = (file, filter, options) =>
  runSuite({files: [file], flags: '', par: 1, env: {TAPE6_FILTER: filter}, ...options});

test('a file run directly runs the tests whose names hold the text', {timeout: 60000}, async t => {
  const one = await direct(FIRST, 'reads the');
  t.equal(one.code, 0);
  t.ok(one.stdout.includes('an embedded test ran'), 'with its embedded tests');
  t.notOk(/the (writing|capital|failing) test ran/.test(one.stdout), 'and no other test');
  t.ok(/first: beforeAll[^]*first: afterAll/.test(one.stdout), 'with the hooks of the file');
  t.ok(
    one.stdout.includes('# filter "reads the": 1 of 5 tests matched'),
    'says that it was partial'
  );

  const skipped = await direct(FIRST, 'last word');
  t.equal(skipped.code, 0, 'a skipped test is a match');
  t.ok(skipped.stdout.includes('SKIP test: drops the last word'));

  const failed = await direct(FIRST, 'breaks on');
  t.equal(failed.code, 1, 'a failure is a failure');
  t.notOk(failed.stdout.includes('No test matches'));

  const later = await direct(DIR + 'waits.js', 'comes after');
  t.equal(later.code, 0);
  t.ok(later.stdout.includes('the later test ran'), 'a file can wait for a test left out');
  t.ok(later.stdout.includes('# filter "comes after": 1 of 2 tests matched'));

  const all = await direct(SECOND, '');
  t.equal(all.code, 0);
  t.ok(
    /the counting test ran[^]*the words test ran/.test(all.stdout),
    'an empty text is no filter'
  );
  t.notOk(all.stdout.includes('# filter'));
});

test('a file run directly fails when no name matches', {timeout: 60000}, async t => {
  const {code, stdout} = await direct(FIRST, 'nowhere');
  t.equal(code, 1);
  t.matchString(stdout, /^not ok 1 No test matches "nowhere"/m);
  t.ok(stdout.includes('# filter "nowhere": 0 of 5 tests matched'));
  t.notOk(/beforeAll|afterAll/.test(stdout), 'and runs no hooks');
});

test('a run of several files filters them as one', {timeout: 120000}, async t => {
  for (const {label, bin} of RUNNERS) {
    const run = (filter, options) =>
      runSuite({bin, files: ['--filter', filter, FIRST, SECOND], flags: '', par: 2, ...options});

    const one = await run('the last line');
    t.equal(one.code, 0, label + ': a match in one file is enough');
    t.ok(/an embedded test ran[^]*the writing test ran/.test(one.stdout), label + ': runs both');
    t.notOk(/the (counting|words) test ran/.test(one.stdout), label + ': and no other test');
    t.notOk(one.stdout.includes('second: '), label + ': no hooks in a file with no match');
    t.ok(
      one.stdout.includes('# filter "the last line": 2 of 7 tests matched'),
      label + ': adds up'
    );

    const none = await run('nowhere');
    t.equal(none.code, 1, label + ': no match in any file fails the run');
    t.matchString(none.stdout, /^not ok 1 No test matches "nowhere"/m, label + ': says so once');
    t.notOk(/beforeAll|not ok 2/.test(none.stdout), label + ': runs nothing');

    const failed = await run('breaks', {flags: 'O'});
    t.equal(failed.code, 1, label + ': a failure is a failure');
    t.notOk(failed.stdout.includes('No test matches'), label + ': and a match');

    const env = {TAPE6_FILTER: 'counts the words'},
      fromEnv = await runSuite({bin, files: [FIRST, SECOND], flags: '', par: 2, env});
    t.equal(fromEnv.code, 0, label + ': takes TAPE6_FILTER');
    t.ok(fromEnv.stdout.includes('# filter "counts the words": 1 of 7 tests matched'), label);

    const both = await run('counts the lines', {env});
    t.ok(both.stdout.includes('# filter "counts the lines": 1 of 7'), label + ': --filter wins');
    t.notOk(both.stdout.includes('the words test ran'), label + ': over the variable');
  }
});

test('a green run that shows failures only says that it was partial', {timeout: 60000}, async t => {
  for (const {label, bin} of [{label: 'direct'}, ...RUNNERS]) {
    const {code, stdout} = await runSuite({
      bin,
      files: [SECOND],
      flags: 'FO',
      par: 1,
      env: {TAPE6_TAP: '', TAPE6_FILTER: 'lines'}
    });
    t.equal(code, 0, label);
    t.ok(stdout.includes('filter "lines": 1 of 2 tests matched'), label);
  }
});
