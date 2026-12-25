import './report-to-parent.js';
import test from '../../../../index.js';

test('throws in a callback', async t => {
  setTimeout(() => {
    throw new Error('thrown in a callback');
  });
  await new Promise(resolve => setTimeout(resolve, 50));
  t.pass('went on');
});
