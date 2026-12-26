import test from '../../../../index.js';

test(
  'breaks while it stops',
  {timeout: 100},
  t =>
    new Promise((_, reject) => {
      t.signal.addEventListener('abort', () => reject(new Error('the cleanup broke')));
    })
);

test('aborts something of its own', async () => {
  AbortSignal.abort().throwIfAborted();
});
