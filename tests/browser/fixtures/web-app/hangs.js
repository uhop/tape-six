import '../load-errors/report-to-parent.js';
import test from '../../../../index.js';

test('hangs', async t => {
  t.pass('started');
  await new Promise(() => {});
});
