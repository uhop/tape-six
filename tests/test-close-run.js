import test from '../index.js';
import ProxyReporter from '../src/reporters/ProxyReporter.js';
import {closeRun} from '../src/utils/close-run.js';

const close = (events, isStopped = false) => {
  const reported = [],
    reporter = new ProxyReporter({failOnce: true, reportTo: event => reported.push(event)});
  reporter.report({type: 'test', test: 0, name: ''});
  for (const event of events) reporter.report(event, true);
  const hasFailed = closeRun(reporter, isStopped);
  return {
    hasFailed,
    end: reported.at(-1),
    failures: reported.filter(event => event.type === 'assert' && event.fail).map(({name}) => name)
  };
};

const open = (test, name) => ({type: 'test', test, name}),
  end = (test, name) => ({type: 'end', test, name}),
  check = fail => ({type: 'assert', test: 1, name: 'checked', fail, marker: new Error()}),
  brokenRe = /^The report of a test file broke off/;

test('the verdict of a run', async t => {
  const file = fail => [open(0, 'FILE: /a.js'), check(fail), end(0, 'FILE: /a.js')];
  await t.test('in order', t => {
    const passed = close(file(false));
    t.equal(passed.hasFailed, false);
    t.match(passed.end, {type: 'end', test: 0, fail: false});
    t.deepEqual(passed.failures, []);
    t.equal(close(file(true)).hasFailed, true);
    t.equal(close(file(false), true).hasFailed, true, 'a stopped run is no success');
  });
  await t.test('a scope is left open', t => {
    // the failure is in the file, and the open test has none
    const events = [open(0, 'FILE: /a.js'), check(true), open(1, 'never ends')],
      {hasFailed, end: last, failures} = close(events);
    t.equal(hasFailed, true);
    t.match(last, {type: 'end', test: 0, fail: true}, 'the run ends all the same');
    t.equal(failures.length, 2);
    t.matchString(failures[1], brokenRe, 'every reporter says why');
    t.equal(close([open(0, 'FILE: /a.js')]).hasFailed, true, 'with nothing failed either');
  });
  await t.test("the run's own scope is closed", t => {
    const {hasFailed, end: last, failures} = close([...file(false), end(0, '')]);
    t.equal(hasFailed, true);
    t.match(last, {type: 'end', test: 0, fail: true});
    t.matchString(failures[0], brokenRe);
  });
});
