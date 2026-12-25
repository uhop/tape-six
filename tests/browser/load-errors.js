import test from '../../index.js';

const dir = 'tests/browser/fixtures/load-errors/',
  // a file that fails at this limit was not heard failing to load; a busy machine takes seconds
  startTimeout = 15000;

// The web UI's worker replaces the globals this page reports through, so it gets its own frame.
const loadHost = () =>
  new Promise(resolve => {
    const iframe = document.createElement('iframe');
    iframe.src = '/' + dir + 'host.html';
    iframe.onload = () => resolve(iframe.contentWindow);
    document.body.append(iframe);
  });

let host = null;
const run = async (...files) => {
  host ??= await loadHost();
  return [
    ...(await host.runFiles(
      files.map(file => dir + file),
      {startTimeout}
    ))
  ];
};

const failures = events => events.filter(event => event.fail && event.type !== 'end');

test('a file that fails to load says why', {timeout: 60000}, async t => {
  const cases = {
    'links.js': /nope/,
    'links.html': /nope/,
    'throws.js': /thrown at load/,
    'throws.html': /thrown at load/,
    'throws-after-await.js': /thrown after await/,
    'registers-then-throws.js': /thrown after a test/,
    'missing-import.js': /Cannot load .*missing-import\.js or a module it imports/,
    'no-such-file.js': /Cannot load .*no-such-file\.js or a module it imports/
  };
  for (const [file, reason] of Object.entries(cases)) {
    const events = await run(file, 'passes.js'),
      failed = failures(events);
    t.equal(failed.length, 1, file + ': fails once');
    t.matchString(String(failed[0]?.name), reason, file + ': says why');
    t.deepEqual(
      events.filter(event => event.type === 'test' && event.test === 0).map(event => event.name),
      ['FILE: /' + dir + file, 'FILE: /' + dir + 'passes.js'],
      file + ': is named, and the next file runs'
    );
    t.notOk(
      events.some(event => event.name === 'ran after the load failed'),
      file + ': runs no test'
    );
  }
});

test('a file that loads is left alone', {timeout: 60000}, async t => {
  for (const file of ['passes.js', 'passes.html']) {
    const events = await run(file);
    t.equal(failures(events).length, 0, file + ': passes');
    t.ok(
      events.some(event => event.name === 'passed'),
      file + ': runs its test'
    );
  }
  const events = await run('fails-in-callback.js');
  t.ok(
    events.some(event => event.name === 'went on'),
    'an error after the first report does not end the file'
  );
});
