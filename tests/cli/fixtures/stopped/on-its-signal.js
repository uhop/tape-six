import test from '../../../../index.js';
import {ready} from './ready.js';

test('has a stopped test inside', t =>
  t.test('stopped by its signal', async t => {
    await new Promise((_, reject) => {
      t.signal.addEventListener('abort', () => reject(t.signal.reason));
      ready('on-its-signal');
    });
  }));
