import process from 'node:process';

import test from '../../../../index.js';

process.on('SIGTERM', () => {});

test('blocks its thread', async t => {
  t.pass('started');
  // the report goes out before the thread blocks
  await new Promise(resolve => setTimeout(resolve, 100));
  // it ends by itself, or a failed test would leave it behind
  const end = Date.now() + 30000;
  while (Date.now() < end);
});
