const newCounts = () => ({tests: 0, asserts: 0, failed: 0, skipped: 0, todo: 0});

const newFile = name => ({name, state: 'waiting', counts: newCounts(), time: null, events: []});

const fields = ['type', 'name', 'test', 'fail', 'skip', 'todo'],
  failureFields = [...fields, 'operator', 'expected', 'actual', 'error', 'at'];

// a kept marker would keep its test's whole frame in memory
const toRecord = event => {
  const record = {};
  for (const field of event.fail ? failureFields : fields) {
    if (event[field] !== undefined) record[field] = event[field];
  }
  if (event.fail && event.marker?.stack) record.stack = event.marker.stack;
  if (event.type === 'end' && event.diffTime !== undefined) record.time = event.diffTime;
  if (event.type === 'console') record.method = event.data.method;
  return record;
};

const isRunScope = event => !event.name && !event.test;

/**
 * The results of a run, taken from its events as a runner reports them: one file's at a time.
 * `view.draw(results)` hears that the list of files changed, `view.add(event, file)` each recorded
 * event, and `view.update(results)` each change of the totals.
 */
export class Results {
  constructor(view) {
    this.view = view;
    this.files = new Map();
    this.events = []; // those outside any file
    this.counts = newCounts();
    this.ended = 0; // files
    this.time = null;
    this.isRunning = false;
    this.isBailedOut = false; // it fails no assertion, so the counts don't show it
    this.file = null; // the open one
    this.scopes = []; // its open tests, itself first
  }
  /** The files that are about to run. */
  expect(names) {
    for (const name of names) this.files.set(name, newFile(name));
    this.view.draw(this);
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
          this.time = event.diffTime ?? null;
          // a stopped run starts no more files
          for (const file of this.files.values()) {
            if (file.state === 'waiting') file.state = 'not run';
          }
          this.view.update(this);
        } else {
          this.#close(event, event.stopped ? 'stopped' : 'passed');
        }
        break;
      case 'terminated':
        // a killed file sends no ends
        while (this.scopes.length) this.#close({type: 'end'}, 'stopped');
        break;
      case 'comment':
      case 'console':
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
      if (!this.files.has(name)) this.expect([name]);
      this.file = this.files.get(name);
      this.file.state = 'running';
    } else {
      this.#count('tests');
    }
    this.scopes.push({hasFailed: false});
    this.#add(toRecord(event));
  }
  #close(event, state) {
    if (this.scopes.pop().hasFailed || event.fail) state = 'failed';
    if (!this.scopes.length) {
      this.file.state = state;
      this.file.time = event.diffTime ?? null;
      ++this.ended;
    }
    this.#add({...toRecord(event), state});
    if (this.scopes.length) return;
    this.file = null;
    this.view.update(this);
  }
  #fail() {
    for (const scope of this.scopes) scope.hasFailed = true;
  }
  #add(record) {
    (this.file || this).events.push(record);
    this.view.add(record, this.file);
  }
  #count(name) {
    ++this.counts[name];
    if (this.file) ++this.file.counts[name];
  }
}

export default Results;
