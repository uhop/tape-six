import test from '../../index.js';
import DriverTestWorker from '../../src/driver/TestWorker.js';
import {testFrameStyle} from '../../src/driver/bootstrap.js';

const tick = (ms = 5) => new Promise(resolve => setTimeout(resolve, ms));

const waitFor = async (predicate, deadline = 2000) => {
  const stop = performance.now() + deadline;
  while (!predicate()) {
    if (performance.now() > stop) throw new Error('waitFor timed out');
    await tick();
  }
};

// a fake driver exposing exactly the API surface the base class uses
const makeFakeDriver = ({closeDelay = 0} = {}) => {
  const driver = {pages: [], contexts: [], closedContexts: 0, browserClosed: false};
  const makePage = context => {
    const handlers = {},
      page = {
        context,
        exposed: {},
        log: [],
        on: (event, fn) => (handlers[event] ||= []).push(fn),
        emit: (event, ...args) => (handlers[event] || []).forEach(fn => fn(...args)),
        exposeFunction: async (name, fn) => (page.exposed[name] = fn),
        goto: async url => page.log.push(['goto', url]),
        evaluate: async (_fn, arg) => page.log.push(['evaluate', arg])
      };
    driver.pages.push(page);
    return page;
  };
  driver.browser = {
    newContext: () => {
      const context = {
        closed: false,
        close: async () => {
          if (context.closed) return;
          context.closed = true;
          ++driver.closedContexts;
          if (closeDelay) await tick(closeDelay);
          context.page?.emit('close');
        }
      };
      context.newPage = async () => (context.page = makePage(context));
      driver.contexts.push(context);
      return context;
    },
    close: async () => (driver.browserClosed = true)
  };
  return driver;
};

class FakeWorker extends DriverTestWorker {
  supportedBrowsers = ['fake'];
  pageErrorEvent = 'pageerror';
  constructor(reporter, numberOfTasks, options, driver) {
    super(reporter, numberOfTasks, options);
    this.driver = driver;
  }
  logError(...args) {
    (this.driver.errors ||= []).push(args);
  }
  async launchBrowser(name, {insecure}) {
    this.driver.launched = {name, insecure};
    return this.driver.browser;
  }
  async newContext(browser, {insecure}) {
    this.driver.contextInsecure = insecure;
    return browser.newContext();
  }
}

const makeReporter = () => {
  const events = [];
  return {events, report: event => events.push(event), state: null};
};

const OPTIONS = {browser: 'fake', serverUrl: 'http://localhost:3210', flags: 'FO'};

test('a task runs to completion through the fake driver', async t => {
  const driver = makeFakeDriver(),
    reporter = makeReporter(),
    worker = new FakeWorker(reporter, 1, {...OPTIONS}, driver);

  const done = new Promise(resolve => (worker.done = resolve));
  worker.execute(['tests/test-a.js']);

  await waitFor(() => driver.pages.length && driver.pages[0].exposed.__tape6_driverReport);
  const page = driver.pages[0];

  t.equal(driver.launched.name, 'fake', 'adapter launched the requested engine');
  t.notOk(driver.launched.insecure, 'http server URL is not insecure');
  t.match(page.log[0], ['goto', 'http://localhost:3210/--tests'], 'origin navigation');
  const iframeArg = page.log.find(([kind, arg]) => kind === 'evaluate' && arg?.srcdoc)?.[1];
  t.ok(iframeArg, 'the test iframe was injected');
  t.equal(iframeArg.domId, 'test-iframe-1');
  t.equal(iframeArg.style, testFrameStyle);
  t.matchString(iframeArg.srcdoc, /window\.__tape6_id = "1";/);

  page.exposed.__tape6_driverReport('1', {type: 'test', test: 0, name: 'suite'});
  page.exposed.__tape6_driverReport('1', {type: 'end', test: 0});
  await done;

  t.equal(driver.closedContexts, 1, 'the task context was closed');
  t.ok(
    reporter.events.some(event => event.type === 'end'),
    'events reached the reporter'
  );

  await worker.cleanup();
  t.ok(driver.browserClosed, 'cleanup closes the browser');
});

test('a frame inside the test cannot report as the test', async t => {
  const driver = makeFakeDriver(),
    worker = new FakeWorker(makeReporter(), 1, {...OPTIONS}, driver);
  worker.execute(['tests/test-a.js']);
  await waitFor(() => driver.pages[0]?.exposed.__tape6_driverError);
  // a driver puts what it exposes into every frame, and index.js looks for these two names
  const names = Object.keys(driver.pages[0].exposed);
  t.notOk(names.includes('__tape6_reporter') || names.includes('__tape6_error'), names.join(', '));
  await worker.cleanup();
});

test('cleanup closes the browser once when two calls overlap', async t => {
  const driver = makeFakeDriver(),
    worker = new FakeWorker(makeReporter(), 1, {...OPTIONS}, driver);
  let closes = 0;
  worker.browser = {
    close: async () => {
      ++closes;
      await tick();
    }
  };
  await Promise.all([worker.cleanup(), worker.cleanup()]);
  t.equal(closes, 1);
});

test('an unsupported file type fails without a browser', async t => {
  const driver = makeFakeDriver(),
    reporter = makeReporter(),
    worker = new FakeWorker(reporter, 1, {...OPTIONS}, driver);

  const done = new Promise(resolve => (worker.done = resolve));
  worker.execute(['tests/test-a.txt']);
  await done;

  t.equal(driver.pages.length, 0, 'no page was opened');
  t.ok(
    reporter.events.some(event => event.fail && /unsupported file type/.test(event.name)),
    'the failure is reported'
  );
  await worker.cleanup();
});

test('a launch failure reports instead of passing silently', async t => {
  const driver = makeFakeDriver(),
    reporter = makeReporter();
  class FailingWorker extends FakeWorker {
    async launchBrowser() {
      throw new Error('engine is not installed');
    }
  }
  const worker = new FailingWorker(reporter, 1, {...OPTIONS}, driver);

  const done = new Promise(resolve => (worker.done = resolve));
  worker.execute(['tests/test-a.js']);
  await done;

  t.ok(
    reporter.events.some(event => event.fail && /engine is not installed/.test(event.name)),
    'the launch failure is a reported test failure'
  );
  t.ok(
    driver.errors?.some(args => args.some(a => /engine is not installed/.test(String(a)))),
    'the diagnostic went through logError, not the console'
  );
  await worker.cleanup();
});

test('a page error before the first report fails the file', {timeout: 5000}, async t => {
  const driver = makeFakeDriver(),
    reporter = makeReporter(),
    worker = new FakeWorker(reporter, 1, {...OPTIONS}, driver);

  const done = new Promise(resolve => (worker.done = resolve));
  worker.execute(['tests/test-a.js']);
  await waitFor(() => driver.pages.length && driver.pages[0].exposed.__tape6_driverReport);
  const page = driver.pages[0];
  page.emit('pageerror', new SyntaxError('no such export'));
  page.emit('pageerror', new Error('a second error'));
  await done;

  const failures = reporter.events.filter(event => event.fail && event.type !== 'end');
  t.equal(failures.length, 1, 'the file fails once');
  t.matchString(failures[0].name, /no such export/, 'with the page error');
  t.ok(
    reporter.events.some(event => event.type === 'test' && event.name === 'FILE: /tests/test-a.js'),
    'the report names the file'
  );
  await worker.cleanup();
});

test('what a page reports after it failed to load is dropped', {timeout: 5000}, async t => {
  const driver = makeFakeDriver(),
    reporter = makeReporter(),
    worker = new FakeWorker(reporter, 1, {...OPTIONS}, driver);

  const done = new Promise(resolve => (worker.done = resolve));
  worker.execute(['tests/test-a.js']);
  await waitFor(() => driver.pages.length && driver.pages[0].exposed.__tape6_driverReport);
  const page = driver.pages[0];
  page.context.close = async () => {
    page.exposed.__tape6_driverReport('1', {type: 'test', test: 0, name: 'FILE: /tests/test-a.js'});
    page.exposed.__tape6_driverReport('1', {type: 'test', test: 1, name: 'registered'});
    page.emit('close');
  };
  page.emit('pageerror', new Error('thrown after registering a test'));
  await done;

  t.deepEqual(
    reporter.events.filter(event => event.type === 'test' || event.type === 'end').map(e => e.type),
    ['test', 'end'],
    'the scopes stay balanced'
  );
  await worker.cleanup();
});

test('a page error with no error in it still fails the file', {timeout: 5000}, async t => {
  const driver = makeFakeDriver(),
    reporter = makeReporter(),
    worker = new FakeWorker(reporter, 1, {...OPTIONS}, driver);

  const done = new Promise(resolve => (worker.done = resolve));
  worker.execute(['tests/test-a.js']);
  await waitFor(() => driver.pages.length && driver.pages[0].exposed.__tape6_driverReport);
  driver.pages[0].emit('pageerror', null);
  await done;

  t.ok(
    reporter.events.some(event => event.fail && event.name === 'null'),
    'a page can throw null'
  );
  await worker.cleanup();
});

test('a page error after the first report fails nothing by itself', async t => {
  const driver = makeFakeDriver(),
    reporter = makeReporter(),
    worker = new FakeWorker(reporter, 1, {...OPTIONS}, driver);

  const done = new Promise(resolve => (worker.done = resolve));
  worker.execute(['tests/test-a.js']);
  await waitFor(() => driver.pages.length && driver.pages[0].exposed.__tape6_driverReport);
  const page = driver.pages[0];
  page.exposed.__tape6_driverReport('1', {type: 'test', test: 0, name: 'FILE: /tests/test-a.js'});
  page.emit('pageerror', new Error('stray'));
  t.equal(driver.closedContexts, 0, 'the page stays open');
  page.exposed.__tape6_driverReport('1', {type: 'end', test: 0});
  await done;

  t.notOk(
    reporter.events.some(event => event.fail),
    'no failure is reported'
  );
  t.ok(
    driver.errors?.some(args => args.some(a => /stray/.test(String(a)))),
    'the error goes through logError'
  );
  await worker.cleanup();
});

test('a script that cannot be fetched fails its file by name', async t => {
  const driver = makeFakeDriver(),
    reporter = makeReporter(),
    worker = new FakeWorker(reporter, 1, {...OPTIONS}, driver);

  const done = new Promise(resolve => (worker.done = resolve));
  worker.execute(['tests/test-a.js']);
  await waitFor(() => driver.pages.length && driver.pages[0].exposed.__tape6_driverError);
  driver.pages[0].exposed.__tape6_driverError('1', 'Script load error');
  await done;

  t.ok(
    reporter.events.some(event => event.type === 'test' && event.name === 'FILE: /tests/test-a.js'),
    'the report names the file'
  );
  t.ok(
    reporter.events.some(event => event.fail && /Script load error/.test(event.name)),
    'the failure is reported'
  );
  await worker.cleanup();
});

test('a page that cannot be set up fails its file', async t => {
  const cases = {
    'no context': {
      newContext() {
        throw new Error('setup refused');
      }
    },
    'no navigation': {
      async newContext() {
        const context = this.driver.browser.newContext(),
          newPage = context.newPage;
        context.newPage = async () =>
          Object.assign(await newPage(), {
            goto: async () => {
              throw new Error('setup refused');
            }
          });
        return context;
      }
    }
  };
  for (const [name, members] of Object.entries(cases)) {
    const reporter = makeReporter(),
      worker = Object.assign(new FakeWorker(reporter, 1, {...OPTIONS}, makeFakeDriver()), members);
    const done = new Promise(resolve => (worker.done = resolve));
    worker.execute(['tests/test-a.js']);
    await done;

    t.equal(
      reporter.events.filter(event => event.fail && /setup refused/.test(event.name)).length,
      1,
      name + ': the file fails once'
    );
    await worker.cleanup();
  }
});

test('a page torn down by a stop owes no failure', async t => {
  const driver = makeFakeDriver(),
    reporter = makeReporter(),
    worker = new FakeWorker(reporter, 1, {...OPTIONS, graceTimeout: 20}, driver);

  const done = new Promise(resolve => (worker.done = resolve));
  worker.execute(['tests/test-a.js']);
  await waitFor(() => driver.pages.length && driver.pages[0].exposed.__tape6_driverReport);
  worker.report('1', {type: 'bail-out', test: 0});
  driver.pages[0].emit('pageerror', new Error('torn down'));
  await done;

  t.notOk(
    reporter.events.some(event => event.fail),
    'the stop is the only verdict'
  );
  await worker.cleanup();
});

test('cooperative drain escalates to a context force-kill', async t => {
  const driver = makeFakeDriver(),
    reporter = makeReporter(),
    worker = new FakeWorker(reporter, 1, {...OPTIONS, graceTimeout: 20}, driver);

  const done = new Promise(resolve => (worker.done = resolve));
  worker.execute(['tests/test-a.js']);
  await waitFor(() => driver.pages.length && driver.pages[0].exposed.__tape6_driverReport);
  const page = driver.pages[0];
  page.log.length = 0;

  worker.destroyTask('1', 'failOnce');
  await waitFor(() => page.log.length > 0);
  const [kind, arg] = page.log[0];
  t.equal(kind, 'evaluate');
  t.equal(arg.domId, 'test-iframe-1', 'terminate goes to the task iframe');
  t.deepEqual(arg.message, {type: 'tape6-terminate', reason: 'failOnce'});
  t.equal(driver.closedContexts, 0, 'no kill before the grace window');

  await waitFor(() => driver.closedContexts === 1);
  t.pass('the context was force-closed after graceTimeout');
  await done;
  t.ok(
    reporter.events.some(event => event.type === 'terminated'),
    'the kill unwinds the scopes the page left open'
  );
  await worker.cleanup();
});

const scopeEvents = reporter =>
  reporter.events
    .filter(event => ['test', 'end', 'terminated'].includes(event.type))
    .map(event => event.type + ' ' + event.test);

// a page goes on reporting until its context has closed: an `end` that came after the
// `terminated` closed the run's own scope, and the summary threw
test('a force-killed page opens and closes no more scopes', {timeout: 5000}, async t => {
  const driver = makeFakeDriver({closeDelay: 100}),
    reporter = makeReporter(),
    worker = new FakeWorker(reporter, 1, {...OPTIONS, graceTimeout: 20}, driver);

  const done = new Promise(resolve => (worker.done = resolve));
  worker.execute(['tests/test-a.js']);
  await waitFor(() => driver.pages.length && driver.pages[0].exposed.__tape6_driverReport);
  const report = driver.pages[0].exposed.__tape6_driverReport;
  report('1', {type: 'test', test: 0, name: 'FILE: /tests/test-a.js'});
  report('1', {type: 'test', test: 1, name: 'hung'});
  worker.destroyTask('1', 'failOnce');
  await waitFor(() => driver.closedContexts === 1);
  report('1', {type: 'end', test: 1});
  report('1', {type: 'end', test: 0});
  await done;

  t.deepEqual(scopeEvents(reporter), ['test 0', 'test 1', 'terminated 0']);
  await worker.cleanup();
});

test('a page that has ended opens no more scopes', {timeout: 5000}, async t => {
  const driver = makeFakeDriver({closeDelay: 100}),
    reporter = makeReporter(),
    worker = new FakeWorker(reporter, 1, {...OPTIONS}, driver);

  const done = new Promise(resolve => (worker.done = resolve));
  worker.execute(['tests/test-a.js']);
  await waitFor(() => driver.pages.length && driver.pages[0].exposed.__tape6_driverReport);
  const report = driver.pages[0].exposed.__tape6_driverReport;
  report('1', {type: 'test', test: 0, name: 'FILE: /tests/test-a.js'});
  report('1', {type: 'end', test: 0});
  report('1', {type: 'test', test: 0, name: 'FILE: /tests/test-a.js'});
  await done;

  t.deepEqual(scopeEvents(reporter), ['test 0', 'end 0']);
  await worker.cleanup();
});

test('a deadline kill reports a failure of its own', async t => {
  const driver = makeFakeDriver(),
    reporter = makeReporter(),
    worker = new FakeWorker(reporter, 1, {...OPTIONS, graceTimeout: 20, workerTimeout: 30}, driver);

  const done = new Promise(resolve => (worker.done = resolve));
  worker.execute(['tests/test-a.js']);
  await waitFor(() => driver.pages.length && driver.pages[0].exposed.__tape6_driverReport);
  driver.pages[0].exposed.__tape6_driverReport('1', {type: 'test', test: 0, name: 'FILE: /a.js'});
  await done;

  t.equal(
    reporter.events.filter(event => event.fail && /^Terminated after 30ms$/.test(event.name))
      .length,
    1,
    'the hung task fails instead of passing silently'
  );
  await worker.cleanup();
});

test('a deadline that drains reports a failure too', async t => {
  const driver = makeFakeDriver(),
    reporter = makeReporter(),
    worker = new FakeWorker(
      reporter,
      1,
      {...OPTIONS, graceTimeout: 1000, workerTimeout: 30},
      driver
    );

  const done = new Promise(resolve => (worker.done = resolve));
  worker.execute(['tests/test-a.js']);
  await waitFor(() => driver.pages.length && driver.pages[0].exposed.__tape6_driverReport);
  const page = driver.pages[0];
  page.exposed.__tape6_driverReport('1', {type: 'test', test: 0, name: 'FILE: /tests/test-a.js'});
  await waitFor(() =>
    page.log.some(([kind, arg]) => kind === 'evaluate' && arg?.message?.reason === 'timeout')
  );
  page.exposed.__tape6_driverReport('1', {type: 'end', test: 0});
  await done;

  t.equal(
    reporter.events.filter(event => event.fail && /^Terminated after 30ms$/.test(event.name))
      .length,
    1,
    'the drained task fails once'
  );
  await worker.cleanup();
});

class SlowLaunchWorker extends FakeWorker {
  async launchBrowser(name, options) {
    await tick(60);
    return super.launchBrowser(name, options);
  }
}

const startFailures = reporter =>
  reporter.events.filter(event => event.fail && /^No tests started in \d+ms$/.test(event.name));

test('a page that stays silent fails at the start limit', {timeout: 5000}, async t => {
  const driver = makeFakeDriver(),
    reporter = makeReporter(),
    worker = new FakeWorker(reporter, 1, {...OPTIONS, startTimeout: 30}, driver);

  const done = new Promise(resolve => (worker.done = resolve));
  worker.execute(['tests/test-a.js']);
  await done;

  t.equal(startFailures(reporter).length, 1, 'the silent file fails once');
  t.equal(driver.closedContexts, 1, 'and its context is closed');
  await worker.cleanup();
});

test('a slow browser launch does not count against the start limit', async t => {
  const driver = makeFakeDriver(),
    reporter = makeReporter(),
    worker = new SlowLaunchWorker(reporter, 1, {...OPTIONS, startTimeout: 40}, driver);

  const done = new Promise(resolve => (worker.done = resolve));
  worker.execute(['tests/test-a.js']);
  await waitFor(() => driver.pages[0]?.log.some(([, arg]) => arg?.srcdoc));
  const report = driver.pages[0].exposed.__tape6_driverReport;
  report('1', {type: 'test', test: 0, name: 'FILE: /tests/test-a.js'});
  report('1', {type: 'end', test: 0});
  await done;

  t.equal(startFailures(reporter).length, 0);
  await worker.cleanup();
});

test('an https server URL asks the adapter for insecure contexts', async t => {
  const driver = makeFakeDriver(),
    reporter = makeReporter(),
    worker = new FakeWorker(reporter, 1, {...OPTIONS, serverUrl: 'https://localhost:3210'}, driver);

  const done = new Promise(resolve => (worker.done = resolve));
  worker.execute(['tests/test-a.js']);
  await waitFor(() => driver.pages.length && driver.pages[0].exposed.__tape6_driverReport);

  t.ok(driver.launched.insecure, 'launch sees insecure');
  t.ok(driver.contextInsecure, 'context sees insecure');

  driver.pages[0].exposed.__tape6_driverReport('1', {type: 'end', test: 0});
  await done;
  await worker.cleanup();
});
