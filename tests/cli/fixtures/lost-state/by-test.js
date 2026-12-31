import test from '../../../../index.js';

test('closes its own scope and the run', t => {
  t.reporter.report({type: 'end', test: 1, name: 'its own'});
  t.reporter.report({type: 'end', test: 0, name: ''});
});
