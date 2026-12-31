const newCounts = () => ({tests: 0, asserts: 0, failed: 0, skipped: 0, todo: 0});

const newLoose = () => ({counts: newCounts(), isBailedOut: false, events: []});

// `state`: idle, waiting, running, passed, failed, or stopped
const newFile = (name, state = 'idle') => ({
  name,
  state,
  counts: newCounts(),
  time: null,
  isBailedOut: false,
  events: []
});

const printTypes = ['console', 'stdout', 'stderr'];

const fields = ['type', 'name', 'test', 'fail', 'skip', 'todo'],
  failureFields = [...fields, 'operator', 'expected', 'actual', 'error', 'at'];

// a kept marker would keep its test's whole frame in memory
const toRecord = event => {
  const record = {};
  for (const field of event.fail ? failureFields : fields) {
    if (event[field] !== undefined) record[field] = event[field];
  }
  // an event of the server has no marker
  const stack = event.marker?.stack ?? event.stackList?.map(line => 'at ' + line).join('\n');
  if (event.fail && stack) record.stack = stack;
  if (event.type === 'end' && event.diffTime !== undefined) record.time = event.diffTime;
  if (printTypes.includes(event.type)) {
    record.type = 'console';
    record.method = event.data?.method ?? event.type;
  }
  return record;
};

const noView = {draw: () => {}, replace: () => {}, add: () => {}, update: () => {}};

const isRunScope = event => !event.name && !event.test;

/**
 * The latest result of each file, over any number of runs. A run's events come as a runner reports
 * them, one file's at a time. The view hears `draw(results)` when the list of files changes,
 * `replace(file)` when a file starts over, `add(event, file)` for each recorded event, and
 * `update(results)` when the totals change; `onFile(file)` is called when a file ends by itself.
 */
export class Results {
  constructor(view = noView, onFile = () => {}) {
    this.view = view;
    this.onFile = onFile;
    this.files = new Map();
    this.loose = newLoose(); // what no file holds
    this.time = null; // of the last run
    this.isRunning = false;
    this.replaced = new Map(); // by the run: the earlier results of its files
    this.reported = 0; // files of the run
    this.file = null; // the open one
    this.scopes = []; // its open tests, itself first
    this.#sum();
  }
  /** Adds files to the list. */
  add(names) {
    const known = this.files.size;
    for (const name of names) {
      if (!this.files.has(name)) this.files.set(name, newFile(name));
    }
    if (this.files.size > known) this.view.draw(this);
  }
  /** Starts a run of these files, and forgets what they reported before. */
  start(names) {
    this.add(names);
    this.isRunning = true;
    this.time = null;
    this.reported = 0;
    this.loose = newLoose();
    this.replaced = new Map(names.map(name => [name, this.files.get(name)]));
    for (const name of names) this.#replace(newFile(name, 'waiting'));
    this.#sum();
    this.view.update(this);
  }
  /** The names of the files in this state. */
  select(state) {
    return [...this.files.values()].filter(file => file.state === state).map(({name}) => name);
  }
  report(event) {
    switch (event.type) {
      case 'test':
        if (!isRunScope(event)) this.#open(event);
        this.view.update(this);
        break;
      case 'end':
        if (isRunScope(event)) {
          this.#end(event);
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
      case 'stdout':
      case 'stderr':
        // written past the console, a line does not say which of the running files it is from
        this.#add(toRecord(event), null);
        break;
      case 'bail-out':
        this.#add(toRecord(event));
        (this.file || this.loose).isBailedOut = true;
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
      this.add([name]);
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
      ++this.states[state];
      ++this.reported;
    }
    this.#add({...toRecord(event), state});
    if (this.scopes.length) return;
    const {file} = this;
    this.file = null;
    this.view.update(this);
    if (state !== 'stopped') this.onFile(file);
  }
  #end(event) {
    this.isRunning = false;
    this.time = event.diffTime ?? null;
    // a stopped run leaves the rest as it was
    for (const [name, file] of this.replaced) {
      if (this.files.get(name).state === 'waiting') this.#replace(file);
    }
    this.replaced.clear();
    this.#sum();
    this.view.update(this);
  }
  #fail() {
    for (const scope of this.scopes) scope.hasFailed = true;
  }
  #replace(file) {
    this.files.set(file.name, file);
    this.view.replace(file);
  }
  #add(record, file = this.file) {
    (file || this.loose).events.push(record);
    this.view.add(record, file);
  }
  #count(name) {
    ++this.counts[name];
    ++(this.file || this.loose).counts[name];
  }
  // the totals are kept up while a run reports, and counted anew when files are replaced
  #sum() {
    this.counts = {...this.loose.counts};
    this.states = {passed: 0, failed: 0, stopped: 0};
    this.isBailedOut = this.loose.isBailedOut; // it fails no assertion, so no count shows it
    for (const {state, counts, isBailedOut} of this.files.values()) {
      for (const name in counts) this.counts[name] += counts[name];
      if (state in this.states) ++this.states[state];
      this.isBailedOut ||= isBailedOut;
    }
  }
}

export default Results;
