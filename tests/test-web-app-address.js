import test from '../index.js';
import {readAddress, withFiles, withSwitch} from '../web-app/address.js';

test('what an address says', t => {
  const bare = readAddress('');
  t.deepEqual(bare.q, []);
  t.equal(bare.parallel, 1);
  t.equal(bare.view, '');
  t.match(bare.options, {failureOnly: false, showData: true, showStack: false, flags: ''});

  const full = readAddress('?q=/tests/a.js&q=@dom&flags=FO&flags=dS&par=5&view=files');
  t.deepEqual(full.q, ['tests/a.js', '@dom']);
  t.equal(full.parallel, 5);
  t.equal(full.view, 'files');
  t.match(full.options, {
    failureOnly: true,
    failOnce: true,
    showData: false,
    showStack: true,
    flags: 'FOdS'
  });

  t.deepEqual(
    readAddress('?q=./tests/&q=/&q=.&q=!/tests/a.js&q=//a.js').q,
    ['tests', '.', '.', '!/tests/a.js', 'a.js'],
    'a name is spelled as in the list'
  );

  const parallel = text => readAddress('?par=' + text).parallel;
  t.deepEqual(['0', '-3', 'x', '1000', '2'].map(parallel), [1, 1, 1, 100, 2]);
});

test('an address with other files', t => {
  t.equal(
    withFiles('?par=4&q=a.js&flags=O', ['tests/b.js', '@dom']),
    '?par=4&flags=O&q=tests/b.js&q=@dom'
  );
  t.equal(withFiles('?q=a.js', []), '', 'no query is left');
  const odd = ['tests/[a&b] #1.js', 'tests/test-*.js', '!tests/ü.js'];
  t.deepEqual(readAddress(withFiles('', odd)).q, odd, 'any name survives');
});

test('an address with a switch turned', t => {
  t.equal(withSwitch('', 'failureOnly', true), '?flags=F');
  t.equal(withSwitch('?flags=FO', 'failureOnly', false), '?flags=O', 'the other flags stay');
  t.equal(withSwitch('', 'showData', false), '?flags=d', 'on, unless the address says no');
  t.equal(withSwitch('?flags=Od', 'showData', true), '?flags=O');
  t.equal(withSwitch('?flags=S&flags=s', 'showStack', true), '?flags=S');
  t.equal(withSwitch('?q=@dom&flags=F', 'failureOnly', false), '?q=@dom');
});
