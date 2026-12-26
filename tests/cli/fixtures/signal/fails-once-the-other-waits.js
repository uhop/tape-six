import {existsSync} from 'node:fs';
import process from 'node:process';
import {setTimeout} from 'node:timers/promises';

import test from '../../../../index.js';

test('fails', {timeout: 60000}, async t => {
  while (!existsSync(process.env.SIGNAL_MARKER)) await setTimeout(20);
  t.fail('the only real failure');
});
