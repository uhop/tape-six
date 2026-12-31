/** Passes everything on to `reporter`, and lets `listener`, another reporter, hear every event. */
export class TeeReporter {
  constructor(reporter, listener) {
    this.reporter = reporter;
    this.listener = listener;
  }

  get failOnce() {
    return this.reporter.failOnce;
  }

  get state() {
    return this.reporter.state;
  }

  get depth() {
    return this.reporter.depth;
  }

  get timer() {
    return this.reporter.timer;
  }

  get signal() {
    return this.reporter.signal;
  }

  get terminating() {
    return this.reporter.terminating;
  }

  set terminating(value) {
    this.reporter.terminating = value;
  }

  abort() {
    this.reporter.abort();
  }

  terminate() {
    this.reporter.terminate();
  }

  flush() {
    return this.reporter.flush();
  }

  report(event, suppressStopTest = false) {
    this.listener.report(event, true);
    this.reporter.report(event, suppressStopTest);
  }
}

export default TeeReporter;
