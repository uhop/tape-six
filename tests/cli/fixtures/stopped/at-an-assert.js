import {setTimeout} from 'node:timers/promises';

import test from '../../../../index.js';
import {ready} from './ready.js';

test('ended before the stop', t => t.pass());

test('stopped at an assert', async t => {
  ready('at-an-assert');
  for (;;) {
    await setTimeout(20);
    t.pass('one more');
  }
});

test('never started', t => t.pass());
