import {setTimeout, clearTimeout} from '../utils/real-timers.js';

// the runner limits the load itself: see EventServer
const DEFAULT_START_TIMEOUT = 5_000;

const parseTimeout = value => {
  if (!value) return DEFAULT_START_TIMEOUT;
  let timeout = Number(value);
  if (isNaN(timeout) || timeout <= 0 || timeout === Infinity) timeout = DEFAULT_START_TIMEOUT;
  return timeout;
};

/**
 * The message handler of a worker thread, shared by the Node, Bun, and Deno workers.
 * `post` sends a message to the parent; `startTimeout` is the raw `TAPE6_WORKER_START_TIMEOUT`.
 */
export const makeMessageHandler = (post, startTimeout) => {
  const timeout = parseTimeout(startTimeout);

  let currentReporter = null,
    pendingTerminate = false,
    hasReported = false,
    noTestsTimer = null;

  const reportToParent = fileName => msg => {
    hasReported = true;
    clearTimeout(noTestsTimer);
    if ((msg.type === 'test' || msg.type === 'end') && !msg.test && !msg.name) {
      msg.name = 'FILE: /' + fileName;
    }
    post(msg);
  };

  const reportNoTests = fileName => {
    post({type: 'test', test: 0, name: 'FILE: /' + fileName});
    post({
      name: `No tests found in ${timeout}ms`,
      test: 0,
      marker: new Error(),
      operator: 'error',
      fail: true
    });
    post({type: 'end', test: 0, name: 'FILE: /' + fileName, fail: true});
  };

  return async msg => {
    // a terminate can land before the reporter exists — remember it, apply at startup
    if (msg?.type === 'terminate') {
      pendingTerminate = true;
      currentReporter?.terminate();
      return;
    }
    try {
      const [{setReporter}, {ProxyReporter}] = await Promise.all([
        import(new URL('test.js', msg.srcName)),
        import(new URL('./reporters/ProxyReporter.js', msg.srcName))
      ]);
      currentReporter = new ProxyReporter({...msg.options, reportTo: reportToParent(msg.fileName)});
      setReporter(currentReporter);
      if (pendingTerminate) currentReporter.terminate();
      await import(msg.testName);
      if (!hasReported) noTestsTimer = setTimeout(() => reportNoTests(msg.fileName), timeout);
    } catch (error) {
      post({type: 'test', test: 0});
      post({type: 'comment', name: 'fail to load: ' + error.message, test: 0});
      post({
        name: String(error),
        test: 0,
        marker: new Error(),
        operator: 'error',
        fail: true,
        data: {
          actual: error
        }
      });
      post({type: 'end', test: 0, fail: true});
    }
  };
};

export default makeMessageHandler;
