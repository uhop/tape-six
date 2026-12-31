import test, {afterAll} from '../../../../index.js';

let reporter;

test('fails', t => {
  reporter = t.reporter;
  t.fail('a real failure');
});

afterAll(() => reporter.report({type: 'end', test: 0, name: ''}));
