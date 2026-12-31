import test from '../../index.js';
import {run, suiteCommand} from './helpers/run-suite.js';

const runFile = async (name, env) => {
  const {cmd, args, options} = suiteCommand({
      ...{flags: '', par: 1, env: {TAPE6_TAP: '', ...env}},
      files: [`tests/cli/fixtures/lost-state/${name}.js`]
    }),
    result = await run(cmd, args, options).catch(error => error);
  return {code: result.code ?? 0, stdout: result.stdout};
};

// a scope that was closed too often takes the verdict along
test('a run that lost its state fails', {timeout: 30000}, async t => {
  for (const name of ['by-hook', 'by-test']) {
    for (const reporter of ['TAPE6_TAP', 'TAPE6_JSONL', 'TAPE6_MIN']) {
      const {code} = await runFile(name, {[reporter]: 'Y'});
      t.equal(code, 1, name + ' with ' + reporter);
    }
  }
  const getLastEnd = async name =>
    (await runFile(name, {TAPE6_JSONL: 'Y'})).stdout
      .split(/\r?\n/)
      .filter(line => line.startsWith('{"type":"end"'))
      .map(line => JSON.parse(line))
      .pop();
  t.match(await getLastEnd('by-hook'), {test: 0, fail: true}, 'the end of the run says so');
  t.match(await getLastEnd('by-test'), {test: 1, fail: true}, 'and that of the test');
});
