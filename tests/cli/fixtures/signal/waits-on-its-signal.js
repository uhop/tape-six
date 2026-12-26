import {writeFileSync} from 'node:fs';
import process from 'node:process';

import test from '../../../../index.js';

test('waits', async t => {
  await new Promise((_, reject) => {
    t.signal.addEventListener('abort', () => reject(t.signal.reason));
    writeFileSync(process.env.SIGNAL_MARKER, '');
  });
});
