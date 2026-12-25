import EventServer from '../src/utils/EventServer.js';
import {htmlTestUrl, iframeId, terminateMessage, testPageSrcdoc} from '../src/driver/bootstrap.js';

export class TestWorker extends EventServer {
  constructor(reporter, numberOfTasks, options) {
    super(reporter, numberOfTasks, options);

    this.importmap = options?.importmap;
    this.counter = 0;
    this.graceTimers = {};
    // file names of the pages that have reported nothing yet
    this.loading = new Map();

    window.__tape6_reporter = (id, event) => {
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
  }
  makeTask(fileName) {
    const id = String(++this.counter),
      flags = this.options.flags || '',
      iframe = document.createElement('iframe');
    iframe.id = iframeId(id);
    iframe.className = 'test-iframe';
    this.loading.set(id, fileName);
    if (/\.html?$/i.test(fileName)) {
      iframe.src = htmlTestUrl(fileName, {id, flags});
      document.body.append(iframe);
      // the page keeps the window its frame starts with, so this hears it load
      iframe.contentWindow.addEventListener('error', event => window.__tape6_pageError(id, event));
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
    // in-page JS can't force-kill a hung iframe script — iframe removal after
    // graceTimeout is a best-effort backstop; a real kill needs a driver
    // (puppeteer / playwright). See ARCHITECTURE.md § Worker control channel.
    if (this.graceTimers[id]) return;
    const iframe = document.getElementById(iframeId(id));
    if (!iframe) return;
    try {
      iframe.contentWindow?.postMessage(terminateMessage(reason), '*');
    } catch {}
    this.graceTimers[id] = setTimeout(() => this.#removeIframe(id), this.graceTimeout);
  }
  #removeIframe(id) {
    this.loading.delete(id);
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
