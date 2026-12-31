import test from '../../../../../index.js';

test('waits', async t => {
  t.pass('started');
  await new Promise(resolve => setTimeout(resolve, 60000));
});
