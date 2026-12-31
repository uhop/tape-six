import '../load-errors/report-to-parent.js';
import test from '../../../../index.js';

test('bails out', t => t.bailOut('no database'));
