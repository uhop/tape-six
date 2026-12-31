// @ts-self-types="./index.d.ts"

import {
  test,
  getTests,
  clearTests,
  getReporter,
  setReporter,
  runTests,
  getConfiguredFlag,
  setTestRunner,
  registerNotifyCallback,
  getTester,
  before,
  after,
  beforeAll,
  afterAll,
  beforeEach,
  afterEach,
  getBeforeAll,
  clearBeforeAll,
  getAfterAll,
  clearAfterAll,
  getBeforeEach,
  clearBeforeEach,
  getAfterEach,
  clearAfterEach,
  abandonTests,
  hasAbandonedTests,
  reportHookError
} from './src/test.js';
import {isStopTest} from './src/State.js';
import {selectTimer} from './src/utils/timer.js';
import defer from './src/utils/defer.js';
import {selectTests, reportFilter} from './src/utils/name-filter.js';
import {setInterval, clearInterval, queueMicrotask} from './src/utils/real-timers.js';
import TapReporter from './src/reporters/TapReporter.js';

// Must be at module load, not init(): tape-six-invariant snapshots hasHost at import.
globalThis[Symbol.for('tape6.invariant.host.v1')] ||= {
  version: 1,
  report(assertion) {
    const tester = getTester();
    if (tester) tester.reportAssertion(assertion);
  }
};

const optionNames = {
  f: 'failureOnly',
  t: 'showTime',
  b: 'showBanner',
  d: 'showData',
  o: 'failOnce',
  n: 'showAssertNumber',
  m: 'monochrome',
  j: 'useJsonL',
  c: 'noConsoleCapture',
  h: 'hideStreams'
};

const init = async () => {
  const isNode = typeof process == 'object' && process.versions?.node,
    isDeno = typeof Deno == 'object',
    isBun = typeof Bun == 'object',
    isCli = isNode || isBun || isDeno,
    isBrowser = typeof window == 'object' && !!window.location,
    options = {};

  let flags = '',
    filter = '';

  if (isBrowser) {
    if (typeof window.__tape6_flags == 'string') {
      flags = window.__tape6_flags;
    } else if (window.location.search) {
      flags = new URLSearchParams(window.location.search.substring(1)).get('flags') || '';
    }
  } else if (isDeno) {
    flags = Deno.env.get('TAPE6_FLAGS') || '';
    filter = Deno.env.get('TAPE6_FILTER') || '';
  } else if (isBun) {
    flags = Bun.env.TAPE6_FLAGS || '';
    filter = Bun.env.TAPE6_FILTER || '';
  } else if (isNode) {
    flags = process.env.TAPE6_FLAGS || '';
    filter = process.env.TAPE6_FILTER || '';
  }

  for (let i = 0; i < flags.length; ++i) {
    const option = flags[i].toLowerCase(),
      name = optionNames[option];
    if (typeof name == 'string') options[name] = option !== flags[i];
  }
  options.flags = flags;

  let originalConsole = null,
    setCurrentReporter = null;
  if (!options.noConsoleCapture && isCli) {
    const {captureConsole, setCurrentReporter: setReporter} = await import(
      new URL('./src/utils/capture-console.js', import.meta.url)
    );
    originalConsole = captureConsole();
    setCurrentReporter = setReporter;
  }

  let reporter = getReporter();
  const startsReporter = !reporter;
  if (!reporter) {
    let hasColors = !options.monochrome;
    if (isBrowser) {
      const id =
        window.__tape6_id || new URLSearchParams(window.location.search.substring(1)).get('id');
      if (typeof window.__tape6_reporter == 'function') {
        const reportTo = event => window.__tape6_reporter(id, event),
          {ProxyReporter} = await import('./src/reporters/ProxyReporter.js');
        reporter = new ProxyReporter({...options, reportTo});
      } else if (window.parent && typeof window.parent.__tape6_reporter == 'function') {
        const reportTo = event => window.parent.__tape6_reporter(id, event),
          {ProxyReporter} = await import('./src/reporters/ProxyReporter.js');
        reporter = new ProxyReporter({...options, reportTo});
      } else if (options.useJsonL) {
        const {JSONLReporter} = await import('./src/reporters/JSONLReporter.js');
        reporter = new JSONLReporter({...options, originalConsole});
      }
    } else if (isDeno) {
      hasColors = !(
        options.monochrome ||
        Deno.env.get('NO_COLOR') ||
        Deno.env.get('NODE_DISABLE_COLORS') ||
        Deno.env.get('FORCE_COLOR') === '0'
      );
      if (Deno.env.get('TAPE6_JSONL')) {
        const {JSONLReporter} = await import('./src/reporters/JSONLReporter.js');
        reporter = new JSONLReporter({...options, originalConsole, hasColors});
      } else if (Deno.env.get('TAPE6_MIN')) {
        const {MinReporter} = await import('./src/reporters/MinReporter.js');
        reporter = new MinReporter({...options, originalConsole});
      } else if (!Deno.env.get('TAPE6_TAP')) {
        const {TTYReporter} = await import('./src/reporters/TTYReporter.js');
        reporter = new TTYReporter({...options, originalConsole, hasColors});
      }
    } else if (isBun) {
      hasColors = !(
        options.monochrome ||
        Bun.env.NO_COLOR ||
        Bun.env.NODE_DISABLE_COLORS ||
        Bun.env.FORCE_COLOR === '0'
      );
      if (Bun.env.TAPE6_JSONL) {
        const {JSONLReporter} = await import('./src/reporters/JSONLReporter.js');
        reporter = new JSONLReporter({...options, originalConsole, hasColors});
      } else if (Bun.env.TAPE6_MIN) {
        const {MinReporter} = await import('./src/reporters/MinReporter.js');
        reporter = new MinReporter({...options, originalConsole});
      } else if (!Bun.env.TAPE6_TAP) {
        const {TTYReporter} = await import('./src/reporters/TTYReporter.js');
        reporter = new TTYReporter({...options, originalConsole, hasColors});
      }
    } else if (isNode) {
      hasColors = !(
        options.monochrome ||
        process.env.NO_COLOR ||
        process.env.NODE_DISABLE_COLORS ||
        process.env.FORCE_COLOR === '0'
      );
      if (process.env.TAPE6_JSONL) {
        const {JSONLReporter} = await import('./src/reporters/JSONLReporter.js');
        reporter = new JSONLReporter({...options, originalConsole, hasColors});
      } else if (process.env.TAPE6_MIN) {
        const {MinReporter} = await import('./src/reporters/MinReporter.js');
        reporter = new MinReporter({...options, originalConsole});
      } else if (!process.env.TAPE6_TAP) {
        const {TTYReporter} = await import('./src/reporters/TTYReporter.js');
        reporter = new TTYReporter({...options, originalConsole, hasColors});
      }
    }
    reporter ||= new TapReporter({
      useJson: true,
      // flat TAP stream: nested-test ids repeat, consumers need 1..N
      renumberAsserts: true,
      failOnce: options.failOnce,
      originalConsole,
      hasColors
    });
    setReporter(reporter);
    setCurrentReporter?.(reporter);
  }

  // a StopTest thrown outside every test body, as from a callback, abandons the bodies
  // in flight; any other error keeps its default handling
  const handleStray = error => {
    if (!isStopTest(error)) return false;
    abandonTests(error);
    return true;
  };
  if (isBrowser || isDeno) {
    addEventListener('error', event => {
      if (handleStray(event.error)) event.preventDefault();
    });
    addEventListener('unhandledrejection', event => {
      if (handleStray(event.reason)) event.preventDefault();
    });
  } else if (isCli) {
    // another listener owns what we pass on; with none, the runtime's default takes it back
    const stopListening = () => {
      process.off('uncaughtException', onException);
      process.off('unhandledRejection', onRejection);
    };
    const onException = error => {
      if (handleStray(error) || process.listenerCount('uncaughtException') > 1) return;
      stopListening();
      queueMicrotask(() => {
        throw error;
      });
    };
    const onRejection = reason => {
      if (handleStray(reason) || process.listenerCount('unhandledRejection') > 1) return;
      stopListening();
      Promise.reject(reason);
    };
    process.on('uncaughtException', onException);
    process.on('unhandledRejection', onRejection);
  }

  if (isBrowser && typeof window.addEventListener == 'function') {
    // Control plane: the parent page posts `tape6-terminate` to drain a running
    // test; there is no in-page force-kill — see ARCHITECTURE.md § Worker control channel.
    window.addEventListener('message', event => {
      if (event.data?.type === 'tape6-terminate') getReporter()?.terminate();
    });
  }

  // Control plane (proc transport): a child spawned by tape6-proc is
  // marked with TAPE6_CONTROL. Open the stdin control channel so the parent
  // can drain / terminate it, and so it stays alive after `end` until told to
  // exit — see ARCHITECTURE.md § Worker control channel.
  const controlled =
    (isDeno && Deno.env.get('TAPE6_CONTROL')) ||
    (isBun && Bun.env.TAPE6_CONTROL) ||
    (isNode && process.env.TAPE6_CONTROL);
  if (controlled) {
    const {listenControlChannel} = await import(
      new URL('./src/utils/control-channel.js', import.meta.url)
    );
    listenControlChannel(getReporter);
  }

  // a direct run: no runner set the reporter, and no parent ends the process
  const ownsProcess = isCli && startsReporter && !controlled;

  return {options, filter, isBrowser, isBun, isDeno, isNode, isCli, ownsProcess};
};

const getTestFileName = ({isBrowser, isBun, isDeno, isNode}) => {
  let testFileName = '';

  if (isBrowser) {
    if (typeof window.__tape6_testFileName == 'string') {
      testFileName = window.__tape6_testFileName;
    } else if (window.location.search) {
      testFileName =
        new URLSearchParams(window.location.search.substring(1)).get('test-file-name') || '';
    }
  } else if (isDeno) {
    testFileName = Deno.env.get('TAPE6_TEST_FILE_NAME') || '';
  } else if (isBun) {
    testFileName = Bun.env.TAPE6_TEST_FILE_NAME || '';
  } else if (isNode) {
    testFileName = process.env.TAPE6_TEST_FILE_NAME || '';
  }

  return testFileName;
};

// shared by overlapping runs; a failed init is dropped so the next run retries it
let settingsRun = null;

const testRunner = async () => {
  // ref'd keep-alive — a bare run holds no other ref'd handle, so a test awaiting
  // only an unref'd timer (AbortSignal.timeout on Node/Bun) would exit 0 mid-suite
  const keepAlive = setInterval(() => {}, 2 ** 31 - 1);
  try {
    settingsRun ??= (async () => {
      await selectTimer();
      return init();
    })().catch(error => {
      settingsRun = null;
      throw error;
    });
    const settings = await settingsRun;

    const {isBrowser, isCli, filter} = settings,
      reporter = getReporter(),
      testFileName = getTestFileName(settings);

    reporter.report({
      type: 'test',
      test: 0,
      name: testFileName ? 'FILE: /' + testFileName : ''
    });

    reporter.state.beforeAll = getBeforeAll();
    clearBeforeAll();
    reporter.state.afterAll = getAfterAll();
    clearAfterAll();
    reporter.state.beforeEach = getBeforeEach();
    clearBeforeEach();
    reporter.state.afterEach = getAfterEach();
    clearAfterEach();
    reporter.state.isBeforeAllUsed = false;

    const currentState = reporter.state,
      counts = {matched: 0, registered: 0};

    for (;;) {
      const tests = getTests();
      if (!tests.length) break;
      clearTests();
      const selected = filter ? selectTests(tests, filter, currentState) : tests;
      counts.registered += tests.length;
      counts.matched += selected.length;
      // with no match, the hooks of the file don't run either
      const canContinue = !selected.length || (await runTests(selected));
      if (!canContinue) break;
      await new Promise(resolve => defer(resolve));
    }

    try {
      await currentState?.runAfterAll();
    } catch (error) {
      reportHookError(reporter, 'afterAll', error);
    }

    if (settings.ownsProcess) reportFilter(reporter, filter, counts, reporter.state?.stopTest);

    // a bail-out aborts the run without failing an assertion — without the flag
    // a directly-run file exits 0 on it; a run that lost its state lost its failures
    const {state} = reporter,
      runHasFailed = !state || state.failed > 0 || state.bailedOut;

    reporter.report({
      type: 'end',
      test: 0,
      name: testFileName ? 'FILE: /' + testFileName : '',
      fail: runHasFailed,
      ...(currentState?.stopped && {stopped: true}),
      ...(filter && counts)
    });

    if (!getConfiguredFlag() && runHasFailed) {
      if (isCli) {
        process.exitCode = 1;
      }
    }
    if (isBrowser && typeof __tape6_reportResults == 'function') {
      __tape6_reportResults(runHasFailed ? 'failure' : 'success');
    }
    if (settings.ownsProcess && hasAbandonedTests()) {
      // an abandoned body's timers would keep the process alive
      await reporter.flush();
      process.exit();
    }
  } finally {
    clearInterval(keepAlive);
  }
};

setTestRunner(testRunner);
if (!getConfiguredFlag()) {
  registerNotifyCallback(testRunner);
}

export {registerTesterMethod} from './src/Tester.js';

export {
  test,
  before,
  after,
  beforeAll,
  afterAll,
  beforeEach,
  afterEach,
  getTester,
  test as suite,
  test as describe,
  test as it
};
export default test;
