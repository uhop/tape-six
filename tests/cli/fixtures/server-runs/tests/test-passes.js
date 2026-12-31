import process from 'node:process';

import test from '../../../../../index.js';

test('passes', t => {
  console.log('captured');
  process.stderr.write('to the error stream\n');
  t.pass('fine');
});
