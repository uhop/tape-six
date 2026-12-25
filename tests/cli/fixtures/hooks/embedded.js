import test from '../../../../index.js';

test('outer', async t => {
  t.beforeAll(() => {
    throw new Error('broken hook');
  });
  t.afterAll(() => console.log('MARK cleaned up'));
  await t.test('first', t => t.pass('first ran'));
  t.pass('outer goes on');
});
test('second', t => t.pass('second ran'));
