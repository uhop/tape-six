import test, {beforeAll} from '../../../../index.js';

// stderr, so it shows while stdout waits for its reader
beforeAll(() => process.stderr.write('MARK beforeAll\n'));

test('long', t => {
  for (let i = 0; i < 4000; ++i) t.pass('assertion ' + i + ' of a long report');
});

test('never settles', {timeout: 100}, () => {
  setInterval(() => process.stdout.write('# still writing\n'), 20);
  return new Promise(() => {});
});
