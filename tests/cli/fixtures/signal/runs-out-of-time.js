import test from '../../../../index.js';

const abortWith = (t, makeError) =>
  new Promise((_, reject) => {
    t.signal.addEventListener('abort', () => reject(makeError()));
  });

test('passes the abort on', {timeout: 100}, t => abortWith(t, () => t.signal.reason));

// WebKit's fetch() rejects with an error of its own
test('gets an abort of the engine', {timeout: 100}, t =>
  abortWith(t, () => new DOMException('Fetch is aborted', 'AbortError'))
);

test('has an embedded test that waits', {timeout: 100}, async t => {
  await t.test('embedded', t => abortWith(t, () => t.signal.reason));
});
