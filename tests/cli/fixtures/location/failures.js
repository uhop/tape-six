import test from '../../../../index.js';

const never = () => new Promise(() => {});

test('one expression', t => t.equal(1, 2));

test('native caller', t => void [1].forEach(x => t.equal(x, 2)));

test('thrown string', () => {
  throw 'oops';
});

test('time limit', {timeout: 20}, never);

test.asPromise('time limit of a promise', {timeout: 20}, never);

[1].forEach(() => test('declared by a native caller', t => t.equal(1, 2)));

test('outer', async t => {
  await t.test('nested expression', tt => tt.equal(1, 2));
  await t.test('nested time limit', {timeout: 20}, never);
});

test('outer expression', t => t.test('inner expression', tt => tt.equal(1, 2)));
