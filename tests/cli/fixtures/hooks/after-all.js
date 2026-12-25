import test, {afterAll} from '../../../../index.js';

afterAll(() => console.log('MARK cleaned up'));
afterAll(() => {
  throw new Error('broken hook');
});

test('first', t => t.pass('first ran'));
test('second', t => t.pass('second ran'));
