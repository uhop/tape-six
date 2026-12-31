import '../load-errors/report-to-parent.js';
import test from '../../../../index.js';

test('scheme', t =>
  t.comment(matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
