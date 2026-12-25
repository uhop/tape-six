import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';

import test from '../../index.js';
import {withTestServer} from '../../src/test-server.js';
import {resolvePatterns, resolveTests} from '../../src/utils/config.js';

import {RUNNERS, runSuite} from './helpers/run-suite.js';
import {runDriver} from './helpers/run-driver.js';

const FILES = [
  'tests/test-a.js',
  'tests/test-b.js',
  'tests/test-c.ts',
  'tests/[id].js',
  'tests/dom/one.js',
  'tests/dom/deep/two.js',
  'tests/dom/test-dom.js',
  'tests/events/three.js',
  'tests/.hidden/four.js',
  'tests/node_modules/dep/test-dep.js',
  'node_modules/dep/test-dep.js',
  '@zxc.js',
  '!bang.js'
];

const CONFIG = {
  tests: ['/tests/test-*.js', '/tests/dom/test-*.js', '/tests/none-yet/*.js'],
  cli: '/tests/test-*.ts',
  browser: ['/tests/events/*.js'],
  dom: ['/tests/dom/*.js', '@events'],
  events: '/tests/events/*.js',
  noDeep: ['/tests/dom/**/*.js', '!/tests/dom/deep/'],
  loop: ['@loop2'],
  loop2: ['/tests/test-a.js', '@loop'],
  onlyNot: ['!/tests/test-a.js'],
  importmap: {imports: {}}
};

let root = '';
test.beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), 'tape6-lists-'));
  for (const name of FILES) {
    mkdirSync(path.join(root, path.dirname(name)), {recursive: true});
    writeFileSync(path.join(root, name), '');
  }
  writeFileSync(path.join(root, 'tape6.json'), JSON.stringify(CONFIG));
});
test.afterAll(() => rmSync(root, {recursive: true, force: true}));

const toPosix = files => files.map(name => name.replaceAll('\\', '/')),
  resolve = async (...list) => toPosix(await resolvePatterns(root, list, 'node')),
  USUAL = ['tests/test-c.ts', 'tests/test-a.js', 'tests/test-b.js', 'tests/dom/test-dom.js'];

const failure = async (...list) => {
  try {
    return 'resolved to ' + JSON.stringify(await resolve(...list));
  } catch (error) {
    return error.message;
  }
};

test('patterns find files as the platform does', async t => {
  const cases = {
    'tests/test-*.js': ['tests/test-a.js', 'tests/test-b.js'],
    'tests/test-?.js': ['tests/test-a.js', 'tests/test-b.js'],
    'tests/test-{b,c}.*': ['tests/test-b.js', 'tests/test-c.ts'],
    'tests/test-[a].js': ['tests/test-a.js'],
    'tests/dom/**': ['tests/dom/deep/two.js', 'tests/dom/one.js', 'tests/dom/test-dom.js'],
    '**/test-d*.js': ['tests/dom/test-dom.js'],
    '**/four.js': [],
    'tests/node_modules/**/*.js': ['tests/node_modules/dep/test-dep.js']
  };
  for (const [pattern, expected] of Object.entries(cases)) {
    t.deepEqual(await resolve(pattern), expected, pattern);
  }
});

test('a named file is taken as it is', async t => {
  for (const name of ['tests/test-a.js', './tests/test-a.js', '/tests/test-a.js']) {
    t.deepEqual(await resolve(name), ['tests/test-a.js'], name);
  }
  t.deepEqual(
    await resolve(path.join(root, 'tests', 'test-a.js')),
    ['tests/test-a.js'],
    'full path'
  );
  t.deepEqual(
    await resolve('tests/[id].js'),
    ['tests/[id].js'],
    'a name that looks like a pattern'
  );
  t.deepEqual(await resolve('./@zxc.js', '/@zxc.js'), ['@zxc.js'], 'a name that starts with @');
  t.deepEqual(await resolve('./!bang.js'), ['!bang.js'], 'a name that starts with !');
});

test('a folder means the usual files inside it', async t => {
  t.deepEqual(await resolve('tests/dom'), ['tests/dom/test-dom.js']);
  t.deepEqual(await resolve('tests/dom/'), ['tests/dom/test-dom.js']);
  t.deepEqual(await resolve('.'), USUAL);
  t.deepEqual(await resolve('tests/dom/**', '!tests/dom/deep'), [
    'tests/dom/one.js',
    'tests/dom/test-dom.js'
  ]);
});

test('an exclusion applies to what comes before it, or to the usual files', async t => {
  t.deepEqual(await resolve('tests/test-*.js', '!tests/test-a.js'), ['tests/test-b.js']);
  t.deepEqual(await resolve('!tests/test-a.js', 'tests/[id].js'), [
    ...USUAL.filter(name => name !== 'tests/test-a.js'),
    'tests/[id].js'
  ]);
  t.deepEqual(await resolve('!@dom'), USUAL.slice(0, 3));
});

test('a group stands for its files', async t => {
  t.deepEqual(await resolve('@dom'), [
    'tests/dom/one.js',
    'tests/dom/test-dom.js',
    'tests/events/three.js'
  ]);
  t.deepEqual(await resolve('@events', 'tests/test-a.js'), [
    'tests/events/three.js',
    'tests/test-a.js'
  ]);
  t.deepEqual(await resolve('@browser'), ['tests/events/three.js'], 'a configured list is one');
  t.deepEqual(
    await resolve('tests/dom/deep/two.js', '@noDeep'),
    ['tests/dom/deep/two.js', 'tests/dom/one.js', 'tests/dom/test-dom.js'],
    'its own exclusion stays inside it'
  );
  t.deepEqual(toPosix(await resolveTests(root, 'node')), USUAL, 'the usual files on Node');
  t.deepEqual(toPosix(await resolveTests(root, 'browser')), [
    'tests/events/three.js',
    'tests/test-a.js',
    'tests/test-b.js',
    'tests/dom/test-dom.js'
  ]);
});

// each list on its own would run a file that another one excludes
test('a run that names no files joins its lists into one', async t => {
  const folder = path.join(root, 'joined');
  for (const name of ['test-a.js', 'test-n.js', 'test-b.cjs', 'test-slow.cjs']) {
    mkdirSync(path.join(folder, 'tests'), {recursive: true});
    writeFileSync(path.join(folder, 'tests', name), '');
  }
  const run = async (config, ...list) => {
    writeFileSync(path.join(folder, 'tape6.json'), JSON.stringify(config));
    try {
      return toPosix(
        await (list.length ? resolvePatterns(folder, list, 'node') : resolveTests(folder, 'node'))
      );
    } catch (error) {
      return error.message;
    }
  };

  const config = {
    node: '/tests/test-n.js',
    cli: ['/tests/test-*.cjs'],
    tests: ['/tests/test-*.js', '!/tests/test-slow.cjs', '!/tests/test-n.js']
  };
  t.deepEqual(await run(config), ['tests/test-b.cjs', 'tests/test-a.js']);
  t.deepEqual(
    await run(config, '!tests/test-b.cjs'),
    ['tests/test-a.js'],
    'and so does a leading !'
  );
  t.deepEqual(await run(config, 'tests'), ['tests/test-b.cjs', 'tests/test-a.js'], 'and a folder');
  t.deepEqual(
    await run(config, '@cli', '@tests'),
    ['tests/test-b.cjs', 'tests/test-slow.cjs', 'tests/test-a.js'],
    'a group that a list names stands alone'
  );
  t.deepEqual(
    await run({cli: ['/tests/test-*.cjs'], tests: ['!/tests/test-slow.cjs']}),
    ['tests/test-b.cjs'],
    'a list can hold exclusions alone'
  );
  t.matchString(
    await run({node: ['!/tests/test-n.js'], tests: ['/tests/test-*.js']}),
    /@node: starts with an exclusion/,
    'with nothing before it, an exclusion is a mistake'
  );
  t.matchString(await run({tests: ['/tests']}), /\/tests: a folder, name the files in it/);
});

test('a list with a mistake says what is wrong, all at once', async t => {
  t.matchString(
    await failure('tests/test-a.js', 'tests/test-typo.js'),
    /tests\/test-typo\.js: not found/
  );
  t.matchString(await failure('!tests/test-typo.js'), /tests\/test-typo\.js: not found/);
  t.matchString(await failure('../other.js'), /\.\.\/other\.js: outside the project/);
  t.matchString(await failure('tests/.hidden'), /tests\/\.hidden: no test files in this folder/);
  t.matchString(await failure('@dmo'), /@dmo: no such group.*@tests, @cli, @browser, @dom/);
  t.matchString(await failure('@importmap'), /@importmap: no such group/);
  t.matchString(await failure('@constructor'), /@constructor: no such group/);
  t.matchString(await failure('@loop'), /@loop: contains itself, @loop -> @loop2 -> @loop/);
  t.matchString(await failure('@onlyNot'), /@onlyNot: starts with an exclusion/);
  const both = await failure('tests/one.js', '@two', 'tests/test-a.js');
  t.ok(/tests\/one\.js/.test(both) && /@two/.test(both), 'names every mistake');
});

const NO_FILE = 'tests/cli/fixtures/exit-code/no-such-file.js',
  PASSING = 'tests/cli/fixtures/exit-code/passing-a.js';

// the missing file was dropped, and the run passed on the others
test('a run with a missing file fails and names it', {timeout: 60000}, async t => {
  for (const {label, bin} of RUNNERS) {
    const {code, stdout, stderr} = await runSuite({
      bin,
      files: [PASSING, NO_FILE],
      flags: '',
      par: 1
    });
    t.equal(code, 1, label + ': exits 1');
    t.ok(stdout.includes(NO_FILE + ': not found'), label + ': names the file');
    t.notOk(/passing-a/.test(stdout), label + ': runs nothing');
    t.notOk(/ {4}at /.test(stdout + stderr), label + ': prints no stack');
  }
});

test('the test server resolves groups, and reports mistakes', {timeout: 30000}, t =>
  withTestServer({rootFolder: root}, async base => {
    const get = async query => {
      const response = await fetch(base + '/--patterns?' + new URLSearchParams(query));
      return {status: response.status, body: await response.json()};
    };
    t.deepEqual(await get([['q', '@events']]), {status: 200, body: ['tests/events/three.js']});
    t.deepEqual(await get([['q', '!@dom']]), {
      status: 200,
      body: ['tests/test-a.js', 'tests/test-b.js']
    });
    const wrong = await get([['q', '@dmo']]);
    t.equal(wrong.status, 400);
    t.matchString(wrong.body.error?.message ?? '', /@dmo: no such group/);

    const driver = await runDriver('fake-driver.js', base, ['@dmo']);
    t.equal(driver.code, 1, 'a browser driver exits 1');
    t.matchString(driver.stdout, /@dmo: no such group/, 'and says why');
  })
);
