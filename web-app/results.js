const newCounts = () => ({tests: 0, asserts: 0, failed: 0, skipped: 0, todo: 0});

const fields = ['type', 'name', 'test', 'fail', 'skip', 'todo'],
  failureFields = [...fields, 'operator', 'expected', 'actual', 'error', 'at'];

// a kept marker would keep its test's whole frame in memory
const toRecord = event => {
  const record = {};
  for (const field of event.fail ? failureFields : fields) {
    if (event[field] !== undefined) record[field] = event[field];
  }
  if (event.fail && event.marker?.stack) record.stack = event.marker.stack;
  return record;
};

const isRunScope = event => !event.name && !event.test;

/**
 * The results of a run, taken from its events as a runner reports them: one file's at a time.
 * `view.add(event)` hears each recorded event, `view.update(results)` each change of the totals.
 */
export class Results {
  constructor(view) {
    this.view = view;
    this.files = new Map();
    this.events = []; // those outside any file
    this.counts = newCounts();
    this.isRunning = false;
    this.isBailedOut = false; // it fails no assertion, so the counts don't show it
    this.file = null; // the open one
    this.scopes = []; // its open tests, itself first
  }
  report(event) {
    switch (event.type) {
      case 'test':
        if (isRunScope(event)) {
          this.isRunning = true;
        } else {
          this.#open(event);
        }
        this.view.update(this);
        break;
      case 'end':
        if (isRunScope(event)) {
          this.isRunning = false;
          this.view.update(this);
        } else {
          this.#close(event, 'passed');
        }
        break;
      case 'terminated':
        // a killed file sends no ends
        while (this.scopes.length) this.#close({type: 'end'}, 'stopped');
        break;
      case 'comment':
        this.#add(toRecord(event));
        break;
      case 'bail-out':
        this.#add(toRecord(event));
        this.isBailedOut = true;
        this.#fail();
        this.view.update(this);
        break;
      case 'assert':
      case 'assertion-error':
        this.#add(toRecord(event));
        this.#count('asserts');
        if (event.fail && !event.skip && !event.todo) {
          this.#count('failed');
          this.#fail();
        }
        if (event.skip) this.#count('skipped');
        if (event.todo) this.#count('todo');
        this.view.update(this);
        break;
    }
  }
  #open(event) {
    if (!this.scopes.length) {
      const name = event.name.replace(/^FILE: \//, '');
      this.file = {name, state: 'running', counts: newCounts(), time: null, events: []};
      this.files.set(name, this.file);
    }
    this.scopes.push({hasFailed: false});
    this.#add(toRecord(event));
    this.#count('tests');
  }
  #close(event, state) {
    if (this.scopes.pop().hasFailed || event.fail) state = 'failed';
    this.#add({...toRecord(event), state});
    if (this.scopes.length) return;
    this.file.state = state;
    this.file.time = event.diffTime ?? null;
    this.file = null;
  }
  #fail() {
    for (const scope of this.scopes) scope.hasFailed = true;
  }
  #add(record) {
    (this.file || this).events.push(record);
    this.view.add(record);
  }
  #count(name) {
    ++this.counts[name];
    if (this.file) ++this.file.counts[name];
  }
}

export default Results;
