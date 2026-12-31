import {execFile} from 'node:child_process';
import {mkdir, mkdtemp, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {promisify} from 'node:util';

import test from '../../index.js';
import {withTestServer} from '../../src/test-server.js';
import {createCodeHash} from '../../src/test-server/code.js';

const run = promisify(execFile);

const withProject = async fn => {
  const folder = await mkdtemp(join(tmpdir(), 'tape6-results-'));
  try {
    await mkdir(join(folder, 'tests'));
    await writeFile(join(folder, 'tests/test-a.js'), '1');
    await writeFile(join(folder, 'tests/test-b.js'), '2');
    return await fn(folder);
  } finally {
    // Windows holds a folder until the last process that worked in it is gone
    await rm(folder, {recursive: true, force: true, maxRetries: 10, retryDelay: 50}).catch(
      () => {}
    );
  }
};

const withStore = fn =>
  withProject(folder =>
    withTestServer({rootFolder: folder, results: true}, base => {
      const send = (method, path, body, headers) =>
        fetch(base + '/--results' + path, {method, body: body && JSON.stringify(body), headers});
      return fn({
        folder,
        base,
        send,
        list: async () => (await send('GET', '')).json()
      });
    })
  );

const result = fields => ({
  name: 'Firefox',
  version: '162',
  system: 'Linux',
  state: 'passed',
  counts: {tests: 1, asserts: 2, failed: 0, skipped: 0, todo: 0},
  time: 5,
  code: 'abc',
  events: [{type: 'comment', name: 'a note'}],
  ...fields
});

const a = '/firefox-linux/' + encodeURIComponent('tests/test-a.js'),
  b = '/firefox-linux/' + encodeURIComponent('tests/test-b.js');

test('the latest result of a file is kept', t =>
  withStore(async ({folder, base, send, list}) => {
    t.deepEqual((await list()).results, []);
    t.equal((await send('PUT', a, result())).status, 204);
    t.equal((await send('PUT', b, result())).status, 204);
    t.equal(
      (await send('PUT', a, result({state: 'failed', time: null, version: '163'}))).status,
      204
    );
    const computer = {arch: 'x64', host: 'devbox', about: 'Linux 7\n16 threads'};
    t.equal(
      (await send('PUT', a.replace('firefox', 'node'), result({name: 'Node', ...computer}))).status,
      204,
      'another environment'
    );

    const {code, results} = await list(),
      of = (environment, file) =>
        results.filter(item => item.environment === environment && item.file === file);
    t.equal(code, (await (await fetch(base + '/--code')).json()).code);
    t.equal(results.length, 3);
    const [{date, ...first}] = of('firefox-linux', 'tests/test-a.js');
    t.ok(Math.abs(Date.parse(date) - Date.now()) < 60000, 'has its date');
    t.match(of('node-linux', 'tests/test-a.js')[0], computer);
    const {events, ...summary} = result({state: 'failed', time: null, version: '163'});
    t.deepEqual(first, {environment: 'firefox-linux', file: 'tests/test-a.js', ...summary});
    t.deepEqual(await (await send('GET', a)).json(), events);

    await rm(join(folder, 'tests/test-b.js'));
    t.equal((await list()).results.length, 2, 'a file that is gone has no line');
    t.equal((await send('DELETE', '/firefox-linux')).status, 204);
    t.deepEqual(
      (await list()).results.map(({environment}) => environment),
      ['node-linux']
    );
    t.deepEqual(await readdir(join(folder, 'node_modules/.cache/tape6/results')), ['node-linux']);
  }));

test('a wrong request changes nothing', t =>
  withStore(async ({base, send, list}) => {
    const wrong = [
      result({state: 'stopped'}),
      result({events: 'none'}),
      result({counts: {tests: 'many'}}),
      result({counts: {}}),
      result({counts: null}),
      result({time: 'long'}),
      result({name: undefined}),
      result({host: 5}),
      5
    ];
    for (const body of wrong) t.equal((await send('PUT', a, body)).status, 400);
    const names = [
      'tests/none.js',
      '../package.json',
      '/etc/hosts',
      'tests/../tests/test-a.js',
      '.'
    ];
    for (const name of names) {
      const path = '/firefox-linux/' + encodeURIComponent(name);
      t.equal((await send('PUT', path, result())).status, 404, name);
    }
    for (const path of ['/..%2F..', '/Firefox', '/x', '/%zz', a + '/more', '/']) {
      t.equal((await send('GET', path)).status, 404, path);
    }
    const foreign = {origin: 'http://example.com'};
    t.equal((await send('PUT', a, result(), foreign)).status, 403);
    t.equal((await send('DELETE', '/firefox-linux', undefined, foreign)).status, 403);
    t.equal((await send('PUT', a, result(), {origin: base})).status, 204, 'its own page');
    t.equal((await send('DELETE', '')).status, 405);
    t.equal((await list()).results.length, 1);
  }));

test('a server that others embed keeps nothing', t =>
  withProject(folder =>
    withTestServer({rootFolder: folder}, async base => {
      t.equal((await (await fetch(base + '/--files')).json()).canStore, false);
      t.equal((await fetch(base + '/--results')).status, 404);
      t.equal((await fetch(base + '/--code')).status, 404);
    })
  ));

test('the hash of a project follows its files', async t => {
  const check = async (folder, label) => {
    const getCode = createCodeHash(folder),
      first = await getCode(),
      write = text => writeFile(join(folder, 'tests/test-a.js'), text);
    t.matchString(first, /^[0-9a-f]{16}$/);
    t.equal(await getCode(), first, label + ': the same files');
    t.equal(await createCodeHash(folder)(), first, label + ': and another server');
    await write('changed');
    t.notEqual(await getCode(), first, label + ': a changed file');
    await write('1');
    t.equal(await getCode(), first, label + ': changed back');
    await writeFile(join(folder, 'new.js'), '');
    t.notEqual(await getCode(), first, label + ': a new file');
    await rm(join(folder, 'new.js'));
    await mkdir(join(folder, 'node_modules'), {recursive: true});
    await writeFile(join(folder, 'node_modules/x.js'), '');
    t.equal(await getCode(), first, label + ': packages do not count');
  };
  await withProject(folder => check(folder, 'without Git'));
  await withProject(async folder => {
    const git = (...args) => run('git', args, {cwd: folder});
    await git('init', '-q');
    await writeFile(join(folder, '.gitignore'), 'node_modules\n*.log\n');
    await check(folder, 'with Git');
    const getCode = createCodeHash(folder),
      before = await getCode();
    await writeFile(join(folder, 'run.log'), 'noise');
    t.equal(await getCode(), before, 'with Git: an ignored file');
    await git('add', '-A');
    t.equal(await getCode(), before, 'with Git: a staged file is the same file');
  });
});
