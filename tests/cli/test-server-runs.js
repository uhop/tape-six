import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import http from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

import test from '../../index.js';
import {createTestServer, withTestServer} from '../../src/test-server.js';
import {createHostGuard} from '../../src/test-server/guard.js';
import {runtime} from '../../src/utils/config.js';

const rootFolder = fileURLToPath(new URL('./fixtures/server-runs', import.meta.url)),
  options = {rootFolder, runs: true},
  timeout = 60000;

const start = (base, settings, {headers, signal} = {}) =>
  fetch(base + '/--run', {method: 'POST', body: JSON.stringify(settings), headers, signal});

const readEvents = async function* (response) {
  const decoder = new TextDecoder(),
    reader = response.body.getReader();
  let rest = '';
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    const lines = (rest + decoder.decode(value, {stream: true})).split(/\r?\n/);
    rest = lines.pop();
    for (const line of lines) yield JSON.parse(line);
  }
};

const run = async (base, settings) => {
  const response = await start(base, settings),
    events = [];
  if (response.status !== 200) return {status: response.status, ...(await response.json())};
  for await (const event of readEvents(response)) events.push(event);
  return {
    status: 200,
    events,
    files: events
      .filter(event => event.type === 'test' && event.test === 0 && event.name)
      .map(event => event.name)
      .sort()
  };
};

const passes = 'FILE: /tests/test-passes.js',
  fails = 'FILE: /tests/test-fails.js';

test('the page can learn what to run on the server', async t => {
  await withTestServer(options, async base => {
    const {server} = await (await fetch(base + '/--files')).json();
    t.equal(server.environment.name.toLowerCase(), runtime.name);
    t.matchString(server.environment.version, /^\d+\.\d+/);
    t.deepEqual(server.files, ['tests/test-fails.js', 'tests/test-passes.js']);
    t.deepEqual(Object.keys(server.groups), ['@tests', '@waiting'], 'no group of the browser');

    const patterns = await fetch(base + '/--patterns?on=server&q=tests');
    t.deepEqual(await patterns.json(), server.files, 'a folder holds the files of this runtime');
  });
  await withTestServer({rootFolder}, async base => {
    const answer = await (await fetch(base + '/--files')).json();
    t.notOk('server' in answer, 'a server that others embed runs nothing');
    t.notEqual((await start(base, {})).status, 200);
  });
});

test('a run on the server is streamed to its end', {timeout}, t =>
  withTestServer(options, async base => {
    const all = await run(base, {});
    t.deepEqual(all.files, [fails, passes]);
    t.match(all.events.at(-1), {type: 'end', test: 0, fail: true});
    const find = type => all.events.find(event => event.type === type && !event.skip);
    t.equal(find('console').name, 'captured');
    t.equal(find('stderr')?.name, 'to the error stream');
    t.equal(all.events.filter(event => event.type === 'assert' && event.fail).length, 1);

    const one = await run(base, {q: ['/tests/test-passes.js'], par: 1, flags: 'O'});
    t.deepEqual(one.files, [passes]);
    t.match(one.events.at(-1), {type: 'end', test: 0, fail: false});
  })
);

test('a run that ended makes room at once', {timeout}, t =>
  withTestServer(options, async base => {
    const statuses = new Set();
    for (let i = 0; i < 8; ++i) {
      const {status, events} = await run(base, {q: ['tests/test-passes.js']});
      statuses.add(status + ' ' + events?.at(-1).type);
    }
    t.deepEqual([...statuses], ['200 end']);
  })
);

test('a run uses the tape-six of the project', {timeout}, async t => {
  const folder = await mkdtemp(join(tmpdir(), 'tape6-own-'));
  try {
    const own = join(folder, 'node_modules/tape-six');
    await mkdir(join(own, 'bin'), {recursive: true});
    await mkdir(join(folder, 'tests'));
    await writeFile(join(folder, 'package.json'), '{"type": "module"}');
    await writeFile(join(folder, 'tests/test-a.js'), '');
    await writeFile(join(own, 'package.json'), '{"type": "module", "exports": "./index.js"}');
    await writeFile(join(own, 'index.js'), '');
    await writeFile(join(own, 'bin/tape6.js'), "console.log('the runner of the project');");
    await withTestServer({rootFolder: folder, runs: true}, async base => {
      const {events} = await run(base, {});
      t.deepEqual(events, [{type: 'stdout', name: 'the runner of the project'}]);
    });
  } finally {
    // Windows holds a folder until the last process that worked in it is gone
    await rm(folder, {recursive: true, force: true, maxRetries: 10, retryDelay: 50}).catch(
      () => {}
    );
  }
});

test('a wrong request starts nothing', {timeout}, t =>
  withTestServer(options, async base => {
    const missing = await run(base, {q: ['tests/missing.js']});
    t.equal(missing.status, 400);
    t.matchString(missing.error.message, /tests\/missing\.js: not found/);
    t.equal((await run(base, {q: ['--flags=O']})).status, 400, 'an entry is no option');
    for (const wrong of [{q: 'tests'}, {q: [1]}, {flags: 'F O'}, {flags: '--par'}, {par: -1}, 5]) {
      t.matchString((await run(base, wrong)).error?.message ?? 'ran', /^The body must be/);
    }
    t.equal((await fetch(base + '/--run')).status, 405);

    const headers = {origin: 'http://example.com'},
      foreign = await start(base, {}, {headers});
    t.equal(foreign.status, 403, "another site's page");
    t.equal(
      (await start(base, {}, {headers: {origin: 'null'}})).status,
      403,
      'a page with no site'
    );
    const own = await start(base, {q: ['tests/test-passes.js']}, {headers: {origin: base}});
    t.equal(own.status, 200);
    await own.text();
  })
);

test('one run at a time, and a stopped one makes room', {timeout}, t =>
  withTestServer(options, async base => {
    const controller = new AbortController(),
      response = await start(base, {q: ['@waiting']}, {signal: controller.signal});
    for await (const event of readEvents(response)) {
      if (event.type === 'assert') break;
    }
    const second = await run(base, {});
    t.equal(second.status, 409);
    t.matchString(second.error.message, /already running/);

    controller.abort();
    let next;
    do {
      next = await run(base, {q: ['tests/test-passes.js']});
      // the server hears of the stop a moment later
    } while (next.status === 409);
    t.deepEqual(next.files, [passes]);
  })
);

test('a server that closes ends its run', {timeout}, async t => {
  const server = await createTestServer(options),
    response = await start(server.base, {q: ['@waiting']});
  for await (const event of readEvents(response)) {
    if (event.type === 'assert') break;
  }
  await server.close();
  t.pass('closed');
});

test('a server is reached by its own names alone', async t => {
  const isKnown = createHostGuard('bench.example.com', ['devbox.example.com', '']);
  for (const authority of [
    'localhost:3000',
    'LOCALHOST',
    'app.localhost',
    '127.0.0.1:80',
    '192.168.1.7:3000',
    '[::1]:3000',
    'uhop',
    'uhop.lan:3000',
    'printer.local',
    'a.b.internal',
    'x.home.arpa',
    'bench.example.com:3000',
    'devbox.example.com.',
    undefined
  ]) {
    t.ok(isKnown(authority), String(authority));
  }
  for (const authority of [
    'example.com',
    'evil.devbox.example.com',
    'localhost.example.com',
    '127.0.0.1.example.com',
    'local.example',
    'a b',
    ':',
    '@'
  ]) {
    t.notOk(isKnown(authority), authority);
  }

  const ask = (port, host) =>
    new Promise((resolve, reject) =>
      http
        .get({port, host: '127.0.0.1', path: '/package.json', headers: {host}}, async res => {
          let body = '';
          for await (const chunk of res) body += chunk;
          resolve({status: res.statusCode, body});
        })
        .on('error', reject)
    );
  await withTestServer({...options, allowedHosts: ['devbox.example.com']}, async (_, {port}) => {
    t.equal((await ask(port, 'localhost')).status, 200);
    t.equal((await ask(port, 'devbox.example.com')).status, 200);
    const refused = await ask(port, 'rebound.example.com');
    t.equal(refused.status, 403);
    t.matchString(JSON.parse(refused.body).error.message, /TAPE6_ALLOWED_HOSTS/);
  });
});
