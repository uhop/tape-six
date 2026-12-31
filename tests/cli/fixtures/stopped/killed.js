import {setTimeout} from 'node:timers/promises';

import test from '../../../../index.js';
import {ready} from './ready.js';

test('killed', async t => {
  t.pass('started');
  ready('killed');
  await setTimeout(60000);
});
