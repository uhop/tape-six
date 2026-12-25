import test from '../../../../index.js';

test.beforeAll(() => console.log('first: beforeAll'));
test.afterAll(() => console.log('first: afterAll'));

test('reads the last line', async t => {
  await t.test('in small pieces', t => t.ok(true, 'an embedded test ran'));
});
test('writes the last line', t => t.ok(true, 'the writing test ran'));
test('Reads in capitals', t => t.ok(true, 'the capital test ran'));
test.skip('drops the last word', t => t.ok(false, 'the skipped test ran'));
test('breaks on an empty file', t => t.ok(false, 'the failing test ran'));
