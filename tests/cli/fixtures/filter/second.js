import test from '../../../../index.js';

test.beforeAll(() => console.log('second: beforeAll'));
test.afterAll(() => console.log('second: afterAll'));

test('counts the lines', t => t.ok(true, 'the counting test ran'));
test('counts the words', t => t.ok(true, 'the words test ran'));
