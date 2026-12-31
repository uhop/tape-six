import '../load-errors/report-to-parent.js';
import test from '../../../../index.js';

console.log('at load');

test('prints', t => {
  t.pass('before');
  console.warn('%d of %s', 1, '2', {a: 1});
  t.pass('after');
});
