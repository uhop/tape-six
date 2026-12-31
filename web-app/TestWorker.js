import EventServer from '../src/utils/EventServer.js';
import {hookConsole} from './console.js';
import {
  htmlTestUrl,
  iframeId,
  terminateMessage,
  testFrameStyle,
  testPageSrcdoc
} from '../src/driver/bootstrap.js';

// ids are unique on the page: a frame of an earlier run can still report
let counter = 0;

export class TestWorker extends EventServer {
  constructor(reporter, numberOfTasks, options) {
    super(reporter, numberOfTasks, options);

    this.importmap = options?.importmap;
    this.ids = new Set();
    this.graceTimers = {};
    // file names of the pages that have reported nothing yet
    this.loading = new Map();
    // what the pages printed before their first report, by id
    this.printed = new Map();

    window.__tape6_reporter = (id, event) => {
      if (!this.ids.has(id)) return;
      this.loading.delete(id);
      this.report(id, event);
      if ((event.type === 'end' && event.test === 0) || event.type === 'terminated') {
        this.close(id);
      }
    };
    window.__tape6_error = (id, error) => {
      const fileName = this.loading.get(id);
      // an error after the first report is for the file's own tests to judge
      if (!this.loading.delete(id)) return;
      // a stopped run owes no failure of its own
      if (!this.stopRequested) this.reportLoadFailure(id, fileName, error);
      this.close(id);
    };
    window.__tape6_pageError = (id, event) =>
      window.__tape6_error(id, event.error ?? event.message);
    window.__tape6_pageConsole = (id, console) => {
      if (this.options.noConsoleCapture || this.options.hideStreams) return;
      hookConsole(console, (method, name) => {
        if (!this.liveTasks.has(id)) return;
        const event = {type: 'console', name, data: {method}},
          printed = this.printed.get(id);
        if (printed) {
          printed.push(event);
        } else {
          this.report(id, event);
        }
      });
    };
  }
  report(id, event) {
    super.report(id, event);
    // the file is open now, and holds what its page printed
    const printed = this.printed.get(id);
    if (!printed) return;
    this.printed.delete(id);
    for (const line of printed) super.report(id, line);
  }
  makeTask(fileName) {
    const id = String(++counter),
      flags = this.options.flags || '',
      iframe = document.createElement('iframe');
    iframe.id = iframeId(id);
    iframe.className = 'test-iframe';
    iframe.style.cssText = testFrameStyle;
    this.ids.add(id);
    this.loading.set(id, fileName);
    this.printed.set(id, []);
    if (/\.html?$/i.test(fileName)) {
      iframe.src = htmlTestUrl(fileName, {id, flags});
      document.body.append(iframe);
      // the page keeps the window its frame starts with, so these hear it load
      iframe.contentWindow.addEventListener('error', event => window.__tape6_pageError(id, event));
      window.__tape6_pageConsole(id, iframe.contentWindow.console);
    } else {
      iframe.srcdoc = testPageSrcdoc(fileName, {id, flags, importmap: this.importmap});
      document.body.append(iframe);
    }
    return id;
  }
  destroyTask(id, reason = 'done') {
    if (reason === 'done') {
      this.#removeIframe(id);
      return;
    }
    // a script that never yields blocks this page too: only a driver can stop it.
    // See ARCHITECTURE.md § Worker control channel.
    if (this.graceTimers[id]) return;
    const iframe = document.getElementById(iframeId(id));
    if (!iframe) return;
    try {
      iframe.contentWindow?.postMessage(terminateMessage(reason), '*');
    } catch {}
    this.graceTimers[id] = setTimeout(() => this.#forceKill(id), this.graceTimeout);
  }
  // a removed frame reports nothing more, its file's end included
  #forceKill(id) {
    this.report(id, {type: 'terminated', test: 0});
    this.close(id);
  }
  #removeIframe(id) {
    this.loading.delete(id);
    this.printed.delete(id);
    const grace = this.graceTimers[id];
    if (grace) {
      clearTimeout(grace);
      delete this.graceTimers[id];
    }
    const iframe = document.getElementById(iframeId(id));
    iframe && iframe.parentElement && iframe.parentElement.removeChild(iframe);
  }
}

export default TestWorker;
