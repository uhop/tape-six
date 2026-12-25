import './report-to-parent.js';
import test from '../../../../index.js';

test('registered', t => t.pass('ran after the load failed'));
throw new Error('thrown after a test');
