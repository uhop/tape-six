// @ts-self-types="./TestWorker.d.ts"

import {isStopTest} from '../State.js';
import EventServer from '../utils/EventServer.js';
import {
  htmlTestUrl,
  iframeId,
  supportedTestFileRe,
  terminateMessage,
  testPageSrcdoc
} from './bootstrap.js';

export class TestWorker extends EventServer {
  #ready;
  constructor(reporter, numberOfTasks, options) {
    super(reporter, numberOfTasks, options);
    this.counter = 0;
    this.browser = null;
    this.tasks = {};
    this.graceTimers = {};
    // deferred a microtask: subclass field initializers (the adapter members)
    // run only after super() returns — #init must not read them earlier
    this.#ready = Promise.resolve().then(() => this.#init());
  }

  // the driver adapter — subclasses supply these four members
  get supportedBrowsers() {
    throw new Error('TestWorker subclass must define supportedBrowsers');
  }
  get pageErrorEvent() {
    throw new Error('TestWorker subclass must define pageErrorEvent');
  }
  async launchBrowser() {
    throw new Error('TestWorker subclass must implement launchBrowser(name, {insecure})');
  }
  async newContext() {
    throw new Error('TestWorker subclass must implement newContext(browser, {insecure})');
  }

  // diagnostic sink — embedders/tests may override (the default is fine in driver bins)
  logError(...args) {
    console.error(...args);
  }

  // a browser launch does not count against the file
  get armsStartLimit() {
    return true;
  }

  get insecure() {
    return /^https:/i.test(this.options.serverUrl || '');
  }

  async #init() {
    const name = this.options.browser || this.supportedBrowsers[0];
    if (!this.supportedBrowsers.includes(name)) {
      throw new Error(
        `Unsupported browser "${name}". Supported: ${this.supportedBrowsers.join(', ')}.`
      );
    }
    this.browser = await this.launchBrowser(name, {insecure: this.insecure});
  }

  makeTask(fileName) {
    const id = String(++this.counter);
    if (!supportedTestFileRe.test(fileName)) {
      this.report(id, {
        name: 'unsupported file type: ' + fileName,
        test: 0,
        marker: new Error(),
        operator: 'error',
        fail: true
      });
      this.report(id, {type: 'terminated', test: 0, name: 'FILE: /' + fileName});
      this.close(id);
      return id;
    }
    this.#ready
      .then(() => this.#runTask(id, fileName))
      .catch(error => {
        // Launch/setup failure (e.g. the engine isn't installed): no page
        // exists, so no 'close' event can drive completion — and without a
        // reported failure the run would exit 0 (a false pass).
        this.logError('Failed to run test:', fileName, error);
        this.#failToLoad(id, fileName, error);
        this.close(id);
      });
    return id;
  }

  // opens and closes the file's own scope, or the failure names no file
  #failToLoad(id, fileName, error) {
    const name = 'FILE: /' + fileName;
    this.report(id, {type: 'test', test: 0, name});
    this.report(id, {
      type: 'comment',
      name: 'fail to load: ' + (error?.message || error),
      test: 0
    });
    this.report(id, {
      name: String(error),
      test: 0,
      marker: new Error(),
      operator: 'error',
      fail: true,
      data: {actual: error}
    });
    this.report(id, {type: 'end', test: 0, name, fail: true});
  }

  // Each task runs in its own BrowserContext + Page (full origin/storage
  // isolation), so the Node-side driver can force-kill a hung test by closing
  // the context — the backstop in-page JS can't provide for itself. The test
  // still runs in an iframe inside that page, so the proven srcdoc / importmap
  // injection and the window.parent.__tape6_reporter data plane are unchanged.
  //
  // Completion is driven by the page 'close' event, never directly from a
  // reported event: a normal end, a cooperative drain, and a force-kill all end
  // in the context being closed, so close(id) fires exactly once per task down
  // every path — including the hung-test kill that emits no event at all.
  async #runTask(id, fileName) {
    let context,
      page,
      hasReported = false,
      hasFailed = false;
    const failToLoad = error => {
      if (hasReported || hasFailed) return;
      // a stop or a start limit tears pages down, and reports its own verdict
      if (this.stopRequested || this.timedOutTasks.has(id)) return;
      hasFailed = true;
      this.#failToLoad(id, fileName, error);
    };
    try {
      context = await this.newContext(this.browser, {insecure: this.insecure});
      page = await context.newPage();
    } catch (error) {
      this.logError('Failed to open context for:', fileName, error);
      if (context) context.close().catch(() => {});
      failToLoad(error);
      this.close(id);
      return;
    }
    this.tasks[id] = {context, page};

    page.on('close', () => {
      this.#clearGrace(id);
      if (this.tasks[id]) {
        delete this.tasks[id];
        this.close(id);
      }
    });
    // a module that fails to link or throws fires no script 'error' event, and
    // nothing else would ever end its page
    page.on(this.pageErrorEvent, error => {
      this.logError(error);
      if (hasReported) return;
      failToLoad(error);
      this.destroyTask(id, 'done');
    });

    try {
      await page.exposeFunction('__tape6_reporter', (taskId, event) => {
        // a page that threw after registering tests still runs them while it closes
        if (hasFailed) return;
        hasReported = true;
        try {
          this.report(taskId, event);
          if ((event.type === 'end' && event.test === 0) || event.type === 'terminated') {
            this.destroyTask(taskId, 'done');
          }
        } catch (error) {
          if (!isStopTest(error)) throw error;
        }
      });

      await page.exposeFunction('__tape6_error', (taskId, error) => {
        if (error) failToLoad(error);
        this.destroyTask(taskId, 'done');
      });

      // navigate to the server so the iframe inherits the correct origin
      await page.goto(this.options.serverUrl + '/--tests', {waitUntil: 'load'});
      await page.evaluate(() => {
        document.documentElement.innerHTML = '<head></head><body></body>';
      });

      // forward console messages only after the page is set up
      page.on('console', msg =>
        console[typeof console[msg.type()] == 'function' ? msg.type() : 'log'](msg.text())
      );

      this.armStartLimit(id);
      await this.#runInIframe(id, page, fileName);

      // A stop or a bail-out can fire while this context is still being created
      // — its destroyTask hits a not-yet-tracked task and no-ops. Catch up now
      // that the iframe exists so a just-started task still aborts.
      if (this.stopRequested) this.destroyTask(id, 'failOnce');
    } catch (error) {
      this.logError('Failed to set up test:', fileName, error);
      failToLoad(error);
      this.destroyTask(id, 'done');
    }
  }

  async #runInIframe(id, page, fileName) {
    const flags = this.options.flags || '',
      domId = iframeId(id);

    if (/\.html?$/i.test(fileName)) {
      const url = htmlTestUrl(fileName, {id, flags});
      await page.evaluate(
        ({id, domId, url}) => {
          const iframe = document.createElement('iframe');
          iframe.id = domId;
          iframe.src = url;
          iframe.onerror = error => /** @type {*} */ (window).__tape6_error(id, error);
          document.body.append(iframe);
        },
        {id, domId, url}
      );
    } else {
      const srcdoc = testPageSrcdoc(fileName, {id, flags, importmap: this.options.importmap});
      await page.evaluate(
        ({domId, srcdoc}) => {
          const iframe = document.createElement('iframe');
          iframe.id = domId;
          iframe.srcdoc = srcdoc;
          document.body.append(iframe);
        },
        {domId, srcdoc}
      );
    }
  }

  // Control plane. EventServer calls this with reason ∈ done | failOnce | timeout.
  destroyTask(id, reason = 'done') {
    if (reason === 'done') {
      this.#kill(id);
      return;
    }
    if (this.graceTimers[id]) return; // already draining
    const task = this.tasks[id];
    if (!task) return;
    // Cooperative drain: post `tape6-terminate` into the running test's iframe so
    // it unwinds at the next assertion (StopTest) and its cleanup hooks run. If
    // it doesn't exit within graceTimeout, force-kill by closing the context —
    // the real Node-side kill an in-page iframe can't perform on itself.
    task.page
      .evaluate(
        ({domId, message}) => {
          const iframe = /** @type {*} */ (document.getElementById(domId));
          iframe?.contentWindow?.postMessage(message, '*');
        },
        {domId: iframeId(id), message: terminateMessage(reason)}
      )
      .catch(() => {});
    this.graceTimers[id] = setTimeout(() => this.#forceKill(id), this.graceTimeout);
  }

  // A force-killed page emits no closing events, so unwind the scopes it left
  // open — otherwise the report tree stays unbalanced and the summary with it.
  #forceKill(id) {
    this.#clearGrace(id);
    if (!this.tasks[id]) return; // the page closed on its own while draining
    this.report(id, {type: 'terminated', test: 0});
    this.#kill(id);
  }

  // Idempotent: the page 'close' handler clears tracking and calls close(id),
  // so a second call (e.g. base close() -> destroyTask('done')) finds no task
  // and returns.
  #kill(id) {
    this.#clearGrace(id);
    const task = this.tasks[id];
    if (!task) return;
    // a context that refuses to close fires no page 'close', so finalize here
    // instead — an unclosed task keeps the run from ever completing
    task.context.close().catch(() => this.close(id));
  }

  #clearGrace(id) {
    const grace = this.graceTimers[id];
    if (grace) {
      clearTimeout(grace);
      delete this.graceTimers[id];
    }
  }

  async cleanup() {
    for (const id of Object.keys(this.graceTimers)) {
      clearTimeout(this.graceTimers[id]);
    }
    this.graceTimers = {};
    // Drop task tracking first so the page 'close' events fired by browser.close()
    // below are no-ops (the run has already finished by the time cleanup runs).
    this.tasks = {};
    // cleared before the await: an overlapping cleanup() must not close it twice
    const browser = this.browser;
    this.browser = null;
    if (browser) await browser.close();
  }
}

export default TestWorker;
