import test, {afterEach} from '../../../../index.js';

let calls = 0;
// hooks that clean up run last to first
afterEach(() => console.log('MARK cleaned up'));
afterEach(() => {
  if (!calls++) throw new Error('broken hook');
});

test('first', t => t.pass('first ran'));
test('second', t => t.pass('second ran'));
