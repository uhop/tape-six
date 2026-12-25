import test, {beforeEach, afterEach} from '../../../../index.js';

let calls = 0;
beforeEach(() => {
  if (!calls++) throw new Error('broken hook');
});
afterEach(() => console.log('MARK cleaned up'));

test('first', t => t.pass('first ran'));
test('second', t => t.pass('second ran'));
