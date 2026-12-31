import test from '../index.js';
import EventServer from '../src/utils/EventServer.js';
import defer from '../src/utils/defer.js';

const timeout = ms => new Promise(resolve => setTimeout(resolve, ms));

// Fake reporter: flips state.stopTest when it sees a stopTest / bail-out event,
// mirroring how the real reporters propagate stopTest through preprocess. That
// flag is the signal the control plane's stop/bail trigger keys off.
const makeReporter = () => ({
  state: {stopTest: false},
  report(event) {
    if (event && (event.stopTest || event.type === 'bail-out')) this.state.stopTest = true;
  }
});

// Fake transport: records control-plane calls instead of spawning a worker.
// makeTask hands back a synthetic id; destroyTask logs (id, reason).
const workers = [];

// a task left open holds the process for its start limit
test.afterAll(() => {
  for (const worker of workers) {
    worker.fileQueue = [];
    for (const id of [...worker.liveTasks]) worker.close(id);
  }
});

class FakeWorker extends EventServer {
  constructor(reporter, numberOfTasks, options) {
    super(reporter, numberOfTasks, options);
    workers.push(this);
    this.counter = 0;
    this.made = [];
    this.destroyed = [];
  }
  makeTask(fileName) {
    const id = String(++this.counter);
    this.made.push({id, fileName});
    this.onMade?.();
    return id;
  }
  destroyTask(id, reason) {
    this.destroyed.push({id, reason});
  }
}

test('control channel: createTask tracks live tasks up to parallelism', t => {
  const w = new FakeWorker(makeReporter(), 2, {});
  w.execute(['a.js', 'b.js', 'c.js']);
  t.equal(w.made.length, 2, 'only `parallelism` workers start immediately');
  t.equal(w.liveTasks.size, 2, 'both are tracked as live');
  t.equal(w.fileQueue.length, 1, 'the third file is queued');
});

test(
  'control channel: close terminates with `done` and drains the queue',
  {timeout: 1000},
  async t => {
    const w = new FakeWorker(makeReporter(), 1, {});
    w.execute(['a.js', 'b.js']);
    t.equal(w.made.length, 1, 'one task at a time');

    // await the deferred start itself — a fixed sleep races the wrong scheduler
    // (setTimeout vs requestIdleCallback in browsers)
    const secondStarted = new Promise(resolve => (w.onMade = resolve));
    w.close('1');
    t.deepEqual(
      w.destroyed.at(-1),
      {id: '1', reason: 'done'},
      'finished worker torn down as `done`'
    );
    t.notOk(w.liveTasks.has('1'), 'no longer live');

    await secondStarted;
    t.equal(w.made.length, 2, 'queued file starts once a slot frees');
    t.ok(w.liveTasks.has('2'), 'the queued task is tracked too');
  }
);

test('control channel: stopTest terminates every in-flight worker', t => {
  const w = new FakeWorker(makeReporter(), 3, {});
  w.execute(['a.js', 'b.js', 'c.js']);
  t.equal(w.liveTasks.size, 3, 'three workers in flight');

  // worker 1 reports a failOnce failure (a stopTest event)
  w.report('1', {type: 'assert', fail: true, stopTest: true});

  const aborted = w.destroyed
    .filter(c => c.reason === 'failOnce')
    .map(c => c.id)
    .sort();
  t.deepEqual(aborted, ['1', '2', '3'], 'all live workers told to terminate');
  t.ok(w.stopRequested, 'the stop trigger fired');
});

test('control channel: the stop trigger fires at most once', t => {
  const w = new FakeWorker(makeReporter(), 2, {});
  w.execute(['a.js', 'b.js']);

  w.report('1', {type: 'assert', fail: true, stopTest: true});
  const first = w.destroyed.filter(c => c.reason === 'failOnce').length;
  w.report('1', {type: 'assert', fail: true, stopTest: true});
  const second = w.destroyed.filter(c => c.reason === 'failOnce').length;

  t.equal(first, second, 'no extra terminate calls on a second stopTest event');
});

// The force-kill path closes the task itself — a worker killed after the grace
// window never sends its own `end`. That makes a second close reachable (a
// queued `end` landing after the kill), and a double decrement would end the
// run while siblings are still live.
test('control channel: closing a task twice is a no-op', t => {
  const w = new FakeWorker(makeReporter(), 2, {});
  let doneCount = 0;
  w.done = () => ++doneCount;
  w.execute(['a.js', 'b.js']);

  w.close('1');
  w.close('1');
  t.equal(w.totalTasks, 1, 'the second close does not drop the surviving task');
  t.equal(doneCount, 0, 'the run is not declared finished early');

  w.close('2');
  t.equal(doneCount, 1, 'done fires once, when the last task closes');
});

test('control channel: a buffered stop still cancels the queue', async t => {
  const w = new FakeWorker(makeReporter(), 2, {});
  w.execute(['a.js', 'b.js', 'c.js']);
  w.report('1', {type: 'test', test: 0}); // task 1 claims the pass-through lane

  // task 2's failure is retained behind task 1, so the reporter never sees the
  // stop — the queue must key off the server's own trigger instead
  w.report('2', {type: 'assert', fail: true, stopTest: true});
  t.notOk(w.reporter.state.stopTest, 'the reporter has not seen the stop yet');
  t.ok(w.stopRequested, 'the server has');

  w.close('2');
  t.equal(w.totalTasks, 1, 'no replacement task was scheduled');

  // the queue advance is deferred — ride the same scheduler to observe it
  await new Promise(resolve => defer(resolve));
  t.equal(w.made.length, 2, 'no worker started for the queued file');
});

test('control channel: buffered events are flushed when the run ends', t => {
  const seen = [],
    reporter = {
      state: {stopTest: false},
      report(event) {
        seen.push(event);
        if (event && (event.stopTest || event.type === 'bail-out')) this.state.stopTest = true;
      }
    },
    w = new FakeWorker(reporter, 2, {});
  w.execute(['a.js', 'b.js']);
  w.report('1', {type: 'test', test: 0});
  w.report('2', {type: 'assert', fail: true, name: 'boom'});
  t.notOk(
    seen.some(event => event.name === 'boom'),
    'the failure is buffered behind the pass-through lane'
  );

  // simulate the invariant break this net guards: task 2 disappears without
  // closing, so nothing else would ever release its lane
  --w.totalTasks;
  w.close('1');
  t.ok(
    seen.some(event => event.name === 'boom'),
    'it still reaches the reporter rather than being dropped'
  );
});

test('control channel: a task closed inside makeTask is not tracked as live', t => {
  const w = new FakeWorker(makeReporter(), 1, {workerTimeout: 20});
  w.onMade = () => w.close(String(w.counter));
  w.execute(['unsupported.txt']);

  t.equal(w.liveTasks.size, 0, 'not resurrected as live after the transport closed it');
  t.equal(w.totalTasks, 0, 'accounted for exactly once');
});

const FILE_START = {type: 'test', test: 0, name: 'FILE: /slow.js'};

test('control channel: worker deadline (Layer 2) terminates a slow worker', async t => {
  const w = new FakeWorker(makeReporter(), 1, {workerTimeout: 20});
  w.execute(['slow.js']);
  w.report('1', FILE_START);
  t.equal(w.destroyed.length, 0, 'nothing terminated before the deadline');

  await timeout(50);
  t.deepEqual(
    w.destroyed.at(-1),
    {id: '1', reason: 'timeout'},
    'deadline fired a `timeout` terminate'
  );
});

test('control channel: the deadline waits for the first report', async t => {
  const w = new FakeWorker(makeReporter(), 1, {workerTimeout: 20});
  w.execute(['slow.js']);
  await timeout(50);
  t.equal(w.destroyed.length, 0, 'a file that has not reported spends none of it');
});

test('control channel: completing before the deadline cancels it', async t => {
  const w = new FakeWorker(makeReporter(), 1, {workerTimeout: 30});
  w.execute(['quick.js']);
  w.report('1', FILE_START);
  w.close('1');

  await timeout(60);
  t.notOk(
    w.destroyed.some(c => c.reason === 'timeout'),
    'no `timeout` terminate after a clean close'
  );
});

const makeRecorder = () => ({
  seen: [],
  state: {stopTest: false},
  report(event) {
    this.seen.push(event);
    if (event && (event.stopTest || event.type === 'bail-out')) this.state.stopTest = true;
  }
});

const deadlineFailures = reporter =>
  reporter.seen.filter(event => event.fail && /^Terminated after \d+ms$/.test(event.name));

// A drained worker sends its file's own `end`; a killed one gets a `terminated`
// in its place. The deadline fails the file once either way, inside its scope.
test('control channel: a deadline fails its file once, before the file closes', async t => {
  for (const type of ['end', 'terminated']) {
    const reporter = makeRecorder(),
      w = new FakeWorker(reporter, 1, {workerTimeout: 20});
    w.execute(['slow.js']);
    w.report('1', FILE_START);
    await timeout(50);
    w.report('1', {type, test: 0});
    w.close('1');

    t.deepEqual(
      reporter.seen.map(event => event.type),
      ['test', 'assert', type],
      `${type}: the failure precedes the closing event`
    );
    t.equal(deadlineFailures(reporter).length, 1, `${type}: reported once`);
  }
});

test('control channel: a deadline is reported when the task closes without an end', async t => {
  const reporter = makeRecorder(),
    w = new FakeWorker(reporter, 1, {workerTimeout: 20});
  w.execute(['slow.js']);
  w.report('1', FILE_START);
  await timeout(50);
  w.close('1');
  t.equal(deadlineFailures(reporter).length, 1, 'the failure is not lost');
});

// A killed worker can still deliver a message it queued before the kill. A late
// file `test` opened a scope nothing closed, the next file nested inside it,
// and the run's summary never printed. A late failure still counts.
test('control channel: a closed task opens and closes no scope', t => {
  const reporter = makeRecorder(),
    w = new FakeWorker(reporter, 2, {});
  w.execute(['killed.js', 'next.js']);
  w.close('1');
  w.report('1', {type: 'test', test: 0, name: 'FILE: /killed.js'});
  w.report('1', {type: 'end', test: 0, name: 'FILE: /killed.js'});
  w.report('1', {type: 'terminated', test: 0});
  w.report('1', {type: 'assert', fail: true, name: 'late'});
  t.deepEqual(
    reporter.seen.map(event => event.name),
    ['late'],
    'the scope events are dropped, the failure is not'
  );
});

// an `end` that a page sent after its `terminated` closed the run's own scope
test('control channel: a file that has ended opens and closes no more scopes', t => {
  for (const type of ['end', 'terminated']) {
    const reporter = makeRecorder(),
      w = new FakeWorker(reporter, 1, {});
    w.execute(['slow.js']);
    w.report('1', FILE_START);
    w.report('1', {type: 'test', test: 1, name: 'inner'});
    w.report('1', {type, test: 0});
    w.report('1', {type: 'end', test: 1});
    w.report('1', {type: 'end', test: 0});
    w.report('1', FILE_START);
    w.report('1', {type: 'assert', fail: true, name: 'late'});
    t.deepEqual(
      reporter.seen.map(event => event.type),
      ['test', 'test', type, 'assert'],
      `${type}: only the late failure gets through`
    );
  }
});

const startFailures = reporter =>
  reporter.seen.filter(event => event.fail && /^No tests started in \d+ms$/.test(event.name));

test('control channel: a file that never reports fails at its start limit', async t => {
  const reporter = makeRecorder(),
    w = new FakeWorker(reporter, 1, {startTimeout: 20});
  const nextStarted = new Promise(resolve => {
    w.onMade = () => w.counter === 2 && resolve();
  });
  w.execute(['stuck.js', 'next.js']);
  await nextStarted;

  t.deepEqual(
    reporter.seen.map(event => event.type),
    ['test', 'assert', 'end'],
    'the failure sits in a scope of its own'
  );
  t.equal(reporter.seen[0].name, 'FILE: /stuck.js', 'the scope names the file');
  t.equal(startFailures(reporter).length, 1, 'reported once');
  t.deepEqual(w.destroyed, [{id: '1', reason: 'done'}], 'torn down at once, with no drain');
  t.notOk(w.stopRequested, 'the run goes on');

  // what a dying worker still sends
  w.report('1', {type: 'terminated', test: 0});
  w.close('1');
  t.equal(reporter.seen.length, 3, 'nothing more is reported for it');
});

test('control channel: the first report ends the start limit', async t => {
  const reporter = makeRecorder(),
    w = new FakeWorker(reporter, 1, {startTimeout: 20});
  w.execute(['slow.js']);
  w.report('1', {type: 'stderr', name: 'a warning', test: 0});
  w.report('1', FILE_START);
  await timeout(50);
  t.equal(startFailures(reporter).length, 0, 'no failure');
  t.equal(w.destroyed.length, 0, 'the worker runs on');
});

test('control channel: output alone does not end the start limit', async t => {
  const reporter = makeRecorder(),
    w = new FakeWorker(reporter, 1, {startTimeout: 20});
  w.execute(['stuck.js']);
  w.report('1', {type: 'stderr', name: 'a warning', test: 0});
  await timeout(50);
  t.equal(startFailures(reporter).length, 1);
});

test('control channel: under failOnce a start limit stops the run', async t => {
  const reporter = makeRecorder(),
    w = new FakeWorker(reporter, 2, {startTimeout: 20, failOnce: true});
  w.execute(['stuck.js', 'other.js', 'queued.js']);
  w.report('2', {type: 'test', test: 0, name: 'FILE: /other.js'});
  await timeout(50);
  t.ok(w.stopRequested, 'the stop fired');
  t.deepEqual(
    w.destroyed,
    [
      {id: '2', reason: 'failOnce'},
      {id: '1', reason: 'done'}
    ],
    'the sibling drains, and the stuck file is torn down'
  );
  w.report('2', {type: 'end', test: 0});
  w.close('2');
  await timeout(20);
  t.equal(w.made.length, 2, 'the queued file never starts');
});

test('control channel: a file stopped with the run owes no start failure', async t => {
  const reporter = makeRecorder(),
    w = new FakeWorker(reporter, 2, {startTimeout: 20});
  w.execute(['stuck.js', 'other.js']);
  w.report('2', {type: 'bail-out', test: 0});
  await timeout(50);
  t.equal(startFailures(reporter).length, 0);
});

test('control channel: a transport can hold the start limit back', async t => {
  class PreparingWorker extends FakeWorker {
    get armsStartLimit() {
      return true;
    }
  }
  const reporter = makeRecorder(),
    w = new PreparingWorker(reporter, 1, {startTimeout: 20});
  w.execute(['stuck.js']);
  await timeout(50);
  t.equal(startFailures(reporter).length, 0, 'preparation does not count');
  w.armStartLimit('1');
  await timeout(50);
  t.equal(startFailures(reporter).length, 1, 'the limit counts from the call');
  w.armStartLimit('1');
  await timeout(50);
  t.equal(startFailures(reporter).length, 1, 'a closed task takes no limit');
});

test('control channel: the start limit is 30 s unless configured', t => {
  t.equal(new FakeWorker(makeReporter(), 1, {}).startTimeout, 30000);
  t.equal(new FakeWorker(makeReporter(), 1, {startTimeout: 1234}).startTimeout, 1234);
});

// The terminate marks the worker's later events stopTest. Read as a stop, they
// cancelled every file queued behind the capped one.
test('control channel: a deadline does not stop the other files', async t => {
  const w = new FakeWorker(makeRecorder(), 1, {workerTimeout: 20});
  w.execute(['slow.js', 'next.js']);
  w.report('1', FILE_START);
  await timeout(50);
  w.report('1', {type: 'assert', stopTest: true});
  t.notOk(w.stopRequested, 'the stopped worker does not stop the run');

  const nextStarted = new Promise(resolve => (w.onMade = resolve));
  w.report('1', {type: 'end', test: 0});
  w.close('1');
  await Promise.race([nextStarted, timeout(200)]);
  t.equal(w.made.length, 2, 'the queued file starts');
});

test('control channel: under failOnce a deadline stops the run like a failure', async t => {
  const reporter = makeRecorder(),
    w = new FakeWorker(reporter, 2, {workerTimeout: 20, failOnce: true});
  w.execute(['slow.js', 'other.js', 'queued.js']);
  w.report('1', FILE_START);
  w.report('2', {type: 'test', test: 0, name: 'FILE: /other.js'});
  await timeout(50);
  t.ok(w.stopRequested, 'the stop fired');
  t.ok(
    w.destroyed.some(c => c.id === '2' && c.reason === 'failOnce'),
    'the sibling is told to stop'
  );

  // the sibling's deadline lapses while it drains for the stop: no failure of its own
  w.report('2', {type: 'end', test: 0});
  w.close('2');
  w.report('1', {type: 'end', test: 0});
  w.close('1');
  t.equal(deadlineFailures(reporter).length, 1, 'only the file that hit its deadline fails');
  t.equal(w.made.length, 2, 'the queued file never starts');
});

// a subprocess exits after its `end`, and a page closes after it: the task
// closes later than the file ends, and the deadline must not land in between
test('control channel: a file end disarms its deadline', async t => {
  const reporter = makeRecorder(),
    w = new FakeWorker(reporter, 1, {workerTimeout: 20});
  w.execute(['quick.js']);
  w.report('1', FILE_START);
  w.report('1', {type: 'end', test: 0});
  await timeout(50);
  w.close('1');

  t.notOk(
    w.destroyed.some(c => c.reason === 'timeout'),
    'no `timeout` terminate'
  );
  t.equal(deadlineFailures(reporter).length, 0, 'no deadline failure');
});

test('control channel: no worker deadline unless configured', async t => {
  const w = new FakeWorker(makeReporter(), 1, {});
  t.equal(w.workerTimeout, 0, 'disabled by default');
  w.execute(['x.js']);
  w.report('1', FILE_START);

  await timeout(30);
  t.equal(w.destroyed.length, 0, 'nothing terminated');
});

test('control channel: graceTimeout comes from options with a 5s default', t => {
  t.equal(new FakeWorker(makeReporter(), 1, {}).graceTimeout, 5000, 'default grace timeout');
  t.equal(
    new FakeWorker(makeReporter(), 1, {graceTimeout: 1234}).graceTimeout,
    1234,
    'graceTimeout taken from options'
  );
});

test('control channel: stop() ends the run early', {timeout: 5000}, async t => {
  const w = new FakeWorker(makeReporter(), 2, {}),
    done = new Promise(resolve => (w.done = resolve));
  w.execute(['a.js', 'b.js', 'c.js', 'd.js']);
  w.stop();
  t.deepEqual(
    w.destroyed.map(({id}) => id),
    ['1', '2'],
    'the files that run are asked to stop'
  );
  w.close('1');
  w.close('2');
  await done;
  t.equal(w.made.length, 2, 'no other file starts');
});

test('control channel: a stop reaches a file that has left the queue', {timeout: 5000}, async t => {
  const w = new FakeWorker(makeReporter(), 1, {}),
    done = new Promise(resolve => (w.done = resolve));
  w.execute(['a.js', 'b.js']);
  w.close('1');
  w.stop();
  await done;
  t.equal(w.made.length, 1, 'it does not start');
});
