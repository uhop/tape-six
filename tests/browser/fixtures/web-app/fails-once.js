import '../load-errors/report-to-parent.js';
import test from '../../../../index.js';

// the page that runs the file outlives its frames
const count = (window.parent.__runs = (window.parent.__runs ?? 0) + 1);

test('fails once', t => t.ok(count > 1, 'the second time'));
