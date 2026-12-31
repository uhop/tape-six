import test from '../../../../index.js';
import {allReady} from './ready.js';

test('the only failure', async t => {
  await allReady(4);
  t.fail('on purpose');
});
