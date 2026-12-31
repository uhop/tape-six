import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

import test from '../../index.js';
import {withServer} from '../../src/server.js';
import {withTestServer} from '../../src/test-server.js';
import {describeEnvironment} from '../../src/utils/environment.js';
import {RUNNERS, root, run, suiteCommand} from './helpers/run-suite.js';

const timeout = 60000,
  tapeSix = pathToFileURL(join(root, 'index.js')).href,
  write = (body, name) =>
    `import test from ${JSON.stringify(tapeSix)};\ntest(${JSON.stringify(name)}, ${body});\n`,
  passes = String(t => {
    console.log('printed');
    t.pass();
  }),
  // a block: JavaScriptCore drops the frame of a tail call
  fails = String(t => {
    t.equal(1, 2, 'one is two');
  });

const withProject = async (fn, name = 'mine') => {
  const folder = await mkdtemp(join(tmpdir(), 'tape6-report-'));
  try {
    await mkdir(join(folder, 'tests'));
    await writeFile(
      join(folder, 'package.json'),
      JSON.stringify({name, type: 'module', tape6: {tests: ['/tests/test-*.js']}})
    );
    await writeFile(join(folder, 'tests/test-a.js'), write(passes, 'passes'));
    await writeFile(join(folder, 'tests/test-b.js'), write(fails, 'fails'));
    return await fn(folder);
  } finally {
    // Windows holds a folder until the last process that worked in it is gone
    await rm(folder, {recursive: true, force: true, maxRetries: 10, retryDelay: 50}).catch(
      () => {}
    );
  }
};

const runTests = async (cwd, address, {bin = RUNNERS[0].bin, files = [], env} = {}) => {
  const {cmd, args, options} = suiteCommand({
      ...{bin, flags: '', par: 2, cwd, env},
      files: [...files, '--report-to', address]
    }),
    result = await run(cmd, args, options).catch(error => error);
  return {code: result.code ?? 0, stdout: result.stdout, stderr: result.stderr};
};

const withStore = (rootFolder, fn) =>
  withTestServer({rootFolder, results: true}, base =>
    fn(base, async () => (await fetch(base + '/--results')).json())
  );

for (const {label, bin} of RUNNERS) {
  test(`the ${label} sends the result of each file`, {timeout}, t =>
    withProject(folder =>
      withStore(folder, async (base, list) => {
        const {code, stdout, stderr} = await runTests(folder, base, {bin});
        t.equal(code, 1, 'the exit code is that of the tests');
        t.matchString(stdout, /^# not ok$/m, 'and so is the report');
        t.matchString(stderr, new RegExp('Reporting to ' + base));
        t.notOk(/other code|did not reach/.test(stderr), 'nothing went wrong');

        const answer = await list(),
          results = answer.results.sort((a, b) => (a.file < b.file ? -1 : 1)),
          {id, ...environment} = describeEnvironment();
        t.deepEqual(
          results.map(({file, state, counts}) => [file, state, counts.asserts, counts.failed]),
          [
            ['tests/test-a.js', 'passed', 1, 0],
            ['tests/test-b.js', 'failed', 1, 1]
          ]
        );
        t.match(results[0], {environment: id, ...environment, code: answer.code});

        const read = async file =>
            (await fetch(`${base}/--results/${id}/${encodeURIComponent(file)}`)).json(),
          [passed, failed] = [await read('tests/test-a.js'), await read('tests/test-b.js')];
        t.ok(
          passed.some(event => event.type === 'console' && event.name === 'printed'),
          'with what the test printed'
        );
        const failure = failed.find(event => event.fail && event.type === 'assert');
        t.match(failure, {name: 'one is two', expected: '2', actual: '1'});
        t.matchString(failure.at, /test-b\.js/, 'and the place of the failure');
      })
    )
  );
}

test('a run of one file leaves the results of the others', {timeout}, t =>
  withProject(folder =>
    withStore(folder, async (base, list) => {
      const getDates = async () =>
        Object.fromEntries((await list()).results.map(({file, date}) => [file, date]));
      await runTests(folder, base);
      const before = await getDates(),
        {code} = await runTests(folder, base, {files: ['tests/test-a.js']}),
        after = await getDates();
      t.equal(code, 0);
      t.ok(after['tests/test-a.js'] > before['tests/test-a.js'], 'a new one');
      t.equal(after['tests/test-b.js'], before['tests/test-b.js'], 'the last one');
    })
  )
);

test('a run that cannot report starts no test', {timeout}, t =>
  withProject(async folder => {
    const refused = async (address, message, options) => {
      const {code, stdout, stderr} = await runTests(folder, address, options);
      t.equal(code, 1);
      t.matchString(stderr, message);
      t.notOk(/passes|TAP version/.test(stdout), 'no test ran');
    };
    let gone;
    await withStore(folder, async base => {
      gone = base;
      await refused(base, /--filter/, {files: ['--filter', 'passes']});
      await refused(base, /--filter/, {env: {TAPE6_FILTER: 'passes'}});
    });
    await refused(gone, /ERROR: No tape6-server answers at http:/);
    await refused('http://', /takes the address of a server/);
    await withTestServer({rootFolder: folder}, base => refused(base, /keeps no results/));
    await withProject(
      other =>
        withStore(other, async (base, list) => {
          await refused(base, /is of the project "theirs", and this is "mine"/);
          t.deepEqual((await list()).results, []);
        }),
      'theirs'
    );
  })
);

test('results of other code are kept as such', {timeout}, t =>
  withProject(folder =>
    withProject(other =>
      withStore(other, async (base, list) => {
        await writeFile(join(folder, 'tests/test-c.js'), write(passes, 'new'));
        const {stderr} = await runTests(folder, base),
          {code, results} = await list();
        t.matchString(stderr, /has other code/);
        t.equal(results.length, 2);
        t.ok(results.every(result => result.code !== code));
        t.matchString(stderr, /1 of 3 results did not reach .*test-c\.js/, 'a file it lacks');
      })
    )
  )
);

test('a server that goes away does not fail the run', {timeout}, t =>
  withProject(folder =>
    withServer(
      (req, res) => {
        if (req.method === 'PUT') return res.socket.destroy();
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({project: 'mine', canStore: true, code: ''}));
      },
      async base => {
        const {code, stdout, stderr} = await runTests(folder, base, {files: ['tests/test-a.js']});
        t.equal(code, 0);
        t.matchString(stdout, /^# ok$/m);
        t.matchString(stderr, /1 of 1 results did not reach http:/);
      }
    )
  )
);
