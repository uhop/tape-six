import '../load-errors/report-to-parent.js';
import test from '../../../../index.js';

test('fails after a while', async t => {
  await new Promise(resolve => setTimeout(resolve, 300));
  t.fail('failed late');
});
