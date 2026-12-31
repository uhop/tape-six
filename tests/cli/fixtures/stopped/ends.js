import test from '../../../../index.js';
import {ready} from './ready.js';

test('ended by itself', t => {
  t.pass();
  ready('ends');
});
