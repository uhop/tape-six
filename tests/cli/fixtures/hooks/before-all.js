import test, {beforeAll, afterAll} from '../../../../index.js';

beforeAll(() => {
  throw new Error('broken hook');
});
afterAll(() => console.log('MARK cleaned up'));

test('first', t => t.pass('first ran'));
test('second', t => t.pass('second ran'));
