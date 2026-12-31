import test from '../index.js';
import {compare, print} from '../web-app/compare.js';
import {format, hookConsole} from '../web-app/console.js';
import {signature} from '../src/State.js';

const lines = (expected, actual) => compare(expected, actual).map(line => line.join(' '));

const wrapped = fields => ({...fields, [signature]: signature});

test('values as text', t => {
  t.equal(print('a "b"'), '"a \\"b\\""');
  t.equal(print({b: [1, null], a: {}, 'c-d': []}), '{a: {}, b: [1, null], "c-d": []}');
  t.equal(print({type: 'String', value: 'undefined'}), 'undefined');
  t.equal(print({type: 'String', value: 'class Oops extends Error { more }'}), 'class Oops');
  t.equal(print({type: 'String', value: 'x', more: 1}), '{more: 1, type: "String", value: "x"}');
  t.equal(print(wrapped({type: 'Error', name: 'TypeError', message: 'no'})), 'TypeError: no');
  t.equal(print(wrapped({type: 'RegExp', source: 'a+', flags: 'g'})), '/a+/g');
  t.equal(print(wrapped({type: 'Set', value: [1, 2]})), 'Set [1, 2]');
  t.equal(print(wrapped({type: 'Map', value: {a: 1}})), 'Map {a: 1}');
  t.equal(print([wrapped({type: 'Circular'})]), '[[Circular]]');
  t.equal(print(['x'.repeat(80)]), '[\n  "' + 'x'.repeat(80) + '",\n]', 'long parts get lines');
});

test('the lines that differ', async t => {
  await t.test('short values', t => {
    t.deepEqual(lines(2, 1), ['- 2', '+ 1']);
    t.deepEqual(lines('1', 1), ['- "1"', '+ 1'], 'a text and a number');
    t.deepEqual(lines({b: 1, a: 2}, {a: 2, b: 1}), ['  {a: 2, b: 1}'], 'the order of fields');
  });
  await t.test('texts', t => {
    t.deepEqual(lines('a\nb\nc', 'a\nB\nc'), ['  a', '- b', '+ B', '  c']);
    t.deepEqual(lines('a\r\nb', 'a\nb'), ['- "a\\r\\nb"', '+ "a\\nb"'], 'line ends show');
  });
  await t.test('lists', t => {
    const words = ['one', 'two', 'three', 'four', 'x'.repeat(70)];
    t.deepEqual(
      lines(words, ['one', 'three', 'two', 'four', words[4], 'new']).filter(
        line => !line.startsWith('  ')
      ),
      ['-   "two",', '+   "two",', '+   "new",']
    );
  });
  await t.test('no line is lost or invented', t => {
    // a fixed generator, so that a failure repeats
    let seed = 7;
    const random = n => (seed = (seed * 48271) % 2147483647) % n,
      text = () => Array.from({length: 1 + random(9)}, () => 'abc'[random(3)]).join('\n') + '\n';
    let wrong = 0;
    for (let i = 0; i < 500; ++i) {
      const a = text(),
        b = text(),
        result = compare(a, b),
        side = mark =>
          result
            .filter(line => line[0] !== mark)
            .map(line => line[1])
            .join('\n');
      if (side('+') !== a || side('-') !== b) ++wrong;
    }
    t.equal(wrong, 0);
  });
  await t.test('too long to align', t => {
    const long = mark => Array.from({length: 4000}, (_, i) => mark + i).join('\n'),
      result = compare(long('a'), long('b'));
    t.equal(result.length, 8000);
  });
});

test('console text', t => {
  t.equal(format([]), '');
  t.equal(format(['a', 1, undefined, null, [1], {b: 2}]), 'a 1 undefined null [1] {"b":2}');
  t.equal(format(['%s of %d%% %o', 'x', '5', {a: 1}, 'rest']), 'x of 5% {"a":1} rest');
  t.equal(format(['%c%s', 'color: red', 'red']), 'red');
  t.equal(format(['%s']), '%s', 'a directive with no value');
  t.equal(
    format([{n: 1n}, 2n, Symbol('s'), () => 0]),
    '[object Object] 2n Symbol(s) [Function: (anonymous)]'
  );
  t.matchString(format([new TypeError('no')]), /^TypeError: no\n/);
});

test('a hooked console', t => {
  const printed = [],
    reported = [],
    names = ['log', 'info', 'warn', 'error', 'assert', 'debug'],
    own = Object.fromEntries(names.map(name => [name, (...args) => printed.push([name, ...args])]));
  hookConsole(own, (method, text) => reported.push([method, text]));
  own.log('a', 1);
  own.assert(true, 'fine');
  own.assert(false, 'not fine');
  own.debug('left alone');
  own.log(Object.create(null, {toJSON: {value: () => Symbol.prototype.toString.call(0)}}));
  own.log('%d', Symbol('no number'));
  t.equal(printed.length, 6, 'the browser prints everything');
  t.deepEqual(reported.slice(0, 2), [
    ['log', 'a 1'],
    ['assert', 'not fine']
  ]);
  t.deepEqual(reported.at(-1), ['log', '(a value with no text)'], 'a value never throws');

  for (let i = 0; i < 2000; ++i) own.log(i);
  t.equal(reported.length, 1001);
  t.matchString(reported.at(-1)[1], /own console/, 'says that there is more');
});
