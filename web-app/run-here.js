import {selectTimer} from '../src/utils/timer.js';
import {setReporter} from '../src/test.js';
import {closeRun} from '../src/utils/close-run.js';
import ProxyReporter from '../src/reporters/ProxyReporter.js';
import TestWorker from './TestWorker.js';

const getImportmap = async () => {
  const response = await fetch('/--importmap');
  return response.ok ? response.json() : null;
};

/**
 * Runs test files in this browser, and hands their events to `onEvent` as they come. Resolves to
 * `true` when the run failed or was stopped; `signal` stops it.
 */
export const runHere = async (files, {options, parallel, signal, onEvent}) => {
  await selectTimer();
  const reporter = new ProxyReporter({...options, reportTo: onEvent}),
    worker = new TestWorker(reporter, parallel ?? 1, {...options, importmap: await getImportmap()}),
    stop = () => worker.stop();
  setReporter(reporter);

  reporter.report({type: 'test', test: 0, name: ''});
  if (!signal.aborted) {
    signal.addEventListener('abort', stop);
    await new Promise(resolve => {
      worker.done = resolve;
      worker.execute(files);
    });
    signal.removeEventListener('abort', stop);
  }

  return closeRun(reporter, signal.aborted || worker.stopRequested);
};
