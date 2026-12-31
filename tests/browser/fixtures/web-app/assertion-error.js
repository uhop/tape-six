import '../load-errors/report-to-parent.js';
import test from '../../../../index.js';

test('throws as an assertion library does', t => {
  t.pass('before');
  throw Object.assign(new Error('expected 1 to equal 2'), {
    name: 'AssertionError',
    operator: 'strictEqual',
    actual: 1,
    expected: 2
  });
});
