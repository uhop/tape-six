// @ts-self-types="./State.d.ts"

import {getTimer} from './utils/timer.js';

export const signature = 'tape6-!@#$%^&*';

export class StopTest extends Error {
  constructor(...args) {
    super(...args);

    if (Error.captureStackTrace) Error.captureStackTrace(this, StopTest);

    this.name = 'StopTest';
    if (!this.message) this.message = 'Test stopped';
    this[signature] = signature;
  }
}

export const isStopTest = error =>
  error instanceof StopTest ||
  (error &&
    typeof error == 'object' &&
    error[signature] === signature &&
    error.name === 'StopTest' &&
    typeof error.message == 'string');

export const isAssertionError = error =>
  error &&
  typeof error == 'object' &&
  error.name === 'AssertionError' &&
  typeof error.message == 'string' &&
  typeof error.operator == 'string';

// SpiderMonkey / JavaScriptCore frames: `name@url:line:col`, anonymous `@url:line:col`,
// native `name@[native code]`. Anchored on the trailing position so an error *message*
// that happens to contain an `@` is not mistaken for a frame (V8 keeps the message in
// `stack`; the other two do not).
const webFrameRe = /^.*@(?:.*:\d+:\d+|\[native code\])$/;

export const getStackList = error => {
  const stackList = [];
  for (const line of error.stack.split(/\r?\n/)) {
    const result = /^\s+at\s+(.*)$/.exec(line);
    if (result) {
      stackList.push(result[1].trimEnd());
      continue;
    }
    const text = line.trim();
    if (webFrameRe.test(text)) stackList.push(text);
  }
  return stackList;
};

const nativeFrameRe = /(?:^|[(@])(?:<anonymous>|native(?::\d+:\d+)?|\[native code\])\)?$/;

// tape-six's own files, spelled as this host spells them in a stack
const ownPaths = (() => {
  const [frame = ''] = getStackList(new Error()),
    result = /((?:[a-z][a-z\d+.-]*:\/\/|\/|[a-z]:[\\/]).*)src([\\/])State\.js:/i.exec(frame);
  if (!result) return [];
  const [, root, separator] = result;
  return ['src' + separator, 'bin' + separator, 'index.js:'].map(name => root + name);
})();

const isNativeFrame = frame => nativeFrameRe.test(frame);
const isOwnFrame = frame => ownPaths.some(path => frame.includes(path));

const isSerializedError = value =>
  value && typeof value == 'object' && value[signature] === signature && value.type === 'Error';

const errorLabel = value => (value.name || 'Error') + ': ' + (value.message ?? '');

// walk a serialized error (event.actual / event.error, string or parsed) into
// a display-ready chain: cause labels outer-to-root, the root cause's stack,
// and AggregateError-style members collected from every link
export const getErrorChain = value => {
  if (typeof value == 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!isSerializedError(value)) return null;
  const causes = [],
    errors = [];
  let causeStack = null;
  for (let link = value; link !== undefined;) {
    if (Array.isArray(link.errors)) {
      for (const member of link.errors) {
        errors.push(
          isSerializedError(member)
            ? errorLabel(member)
            : typeof member == 'string'
              ? member
              : JSON.stringify(member)
        );
      }
    }
    const next = link.cause;
    if (next === undefined) break;
    if (isSerializedError(next)) {
      causes.push(errorLabel(next));
      if (typeof next.stack == 'string') causeStack = getStackList(next);
      link = next;
    } else {
      causes.push(typeof next == 'string' ? next : JSON.stringify(next));
      break;
    }
  }
  return causes.length || errors.length ? {causes, errors, causeStack} : null;
};

const replacer =
  (seen = new Set()) =>
  (_, value) => {
    if (typeof value == 'symbol')
      return {type: 'Symbol', value: value.toString(), [signature]: signature};

    if (value && typeof value == 'object') {
      if (value instanceof Error) {
        // errors join the seen set: a cyclic cause chain must not hang stringify
        if (seen.has(value)) return {type: 'Circular', [signature]: signature};
        seen.add(value);
        const result = {
          type: 'Error',
          message: value.message,
          stack: value.stack,
          name: value.name,
          [signature]: signature
        };
        if (value.cause !== undefined) result.cause = value.cause;
        if (Array.isArray(value.errors)) result.errors = value.errors;
        return result;
      }

      if (value instanceof RegExp)
        return {type: 'RegExp', source: value.source, flags: value.flags, [signature]: signature};

      if (value instanceof Set)
        return {type: 'Set', value: Array.from(value), [signature]: signature};

      if (value instanceof Map)
        return {type: 'Map', value: Object.fromEntries(value), [signature]: signature};

      if (seen.has(value)) return {type: 'Circular', [signature]: signature};
      seen.add(value);
    }

    return value;
  };

const serialize = object => {
  try {
    const result = JSON.stringify(object, replacer());
    if (typeof result == 'string') return result;
  } catch {}
  try {
    return JSON.stringify({type: 'String', value: String(object)});
  } catch {}
  return JSON.stringify({
    type: 'Problem',
    value: 'cannot convert value to JSON or string',
    [signature]: signature
  });
};

// last to first; one that throws does not keep the others from cleaning up
const runCleanups = async hooks => {
  const errors = [];
  for (let i = hooks.length - 1; i >= 0; --i) {
    try {
      await hooks[i]();
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length > 1) throw new AggregateError(errors, errors.length + ' hooks failed');
  if (errors.length) throw errors[0];
};

export class State {
  constructor(parent, {name, test, time, skip, todo, failOnce, timer}) {
    this.parent = parent;
    this.name = name || '';
    this.test = test || 0;
    this.marker = null;
    parent = parent || {};
    this.skip = skip || parent.skip;
    this.todo = todo || parent.todo;
    this.failOnce = failOnce || parent.failOnce;
    this.offset = parent.asserts || 0;
    this.asserts = this.skipped = this.failed = 0;
    // direct assertions in this state only — not bumped by updateParent, used by t.plan()
    this.localAsserts = 0;
    // top-level tests under a name filter: a file's `end` event brings them to the runner
    this.matched = this.registered = 0;
    this.stopTest = false;
    // a bail-out aborts the run without failing an assertion, so `failed` never
    // sees it — the verdict needs its own channel or the run reports success
    this.bailedOut = false;
    // the run cut it short, or a test inside it
    this.stopped = false;
    this.timer = timer || parent.timer || getTimer();
    this.startTime = this.time = time || this.timer.now();
    this.abortController = new AbortController();

    this.beforeAll = [];
    this.afterAll = [];
    this.beforeEach = [];
    this.afterEach = [];
    this.isBeforeAllUsed = false;
    this.isBeforeAllFailed = false;
  }

  get signal() {
    return this.abortController.signal;
  }

  abort() {
    if (this.abortController.signal.aborted) return;
    this.abortController.abort();
  }

  dispose() {
    this.abort();
  }

  updateParent() {
    if (!this.parent) return;
    this.parent.asserts += this.asserts;
    this.parent.skipped += this.skipped;
    this.parent.failed += this.failed;
    this.parent.matched += this.matched;
    this.parent.registered += this.registered;
    this.parent.stopped ||= this.stopped;
  }

  #beforeAllRun = null;
  #afterAllRun = null;

  // overlapping callers share one run of the hooks
  async runBeforeAll() {
    const run = (this.#beforeAllRun ??= (async () => {
      try {
        for (const fn of this.beforeAll) {
          await fn();
        }
      } finally {
        // beforeAll hooks run only once, and afterAll cleans up after a failed one too
        this.beforeAll = [];
        this.isBeforeAllUsed = true;
      }
    })());
    try {
      await run;
    } finally {
      if (this.#beforeAllRun === run) this.#beforeAllRun = null;
    }
  }

  async runAfterAll() {
    if (!this.isBeforeAllUsed) return;
    const run = (this.#afterAllRun ??= (async () => {
      try {
        await runCleanups(this.afterAll);
      } finally {
        this.afterAll = [];
        this.isBeforeAllUsed = false;
      }
    })());
    try {
      await run;
    } finally {
      if (this.#afterAllRun === run) this.#afterAllRun = null;
    }
  }

  async runBeforeEach() {
    for (const fn of this.beforeEach) {
      await fn();
    }
  }

  runAfterEach() {
    return runCleanups(this.afterEach);
  }

  // where the test was declared, or its closest ancestor declared outside tape-six
  #getDeclaration(test) {
    let isFound = false;
    for (const state of this) {
      isFound ||= state.test === test;
      if (!isFound || typeof state.marker?.stack != 'string') continue;
      const frame = getStackList(state.marker).find(
        frame => !isNativeFrame(frame) && !isOwnFrame(frame)
      );
      if (frame) return frame;
    }
    return undefined;
  }

  preprocess(event) {
    // processed events were already stamped by the originating (worker) State
    // chain — re-merging this chain's skip miscounts buffered failures as skipped
    const processed = event.processed === true;
    event = {
      ...event,
      skip: event.skip || (!processed && this.skip),
      todo: event.todo || (!processed && this.todo),
      processed: true
    };
    !event.type && (event.type = 'assert');

    if (typeof event.time !== 'number' || !event.time) {
      event.time = this.timer.now();
      delete event.diffTime;
    }

    if (event.type === 'test') return event;

    const isFailed = event.fail && !event.todo && !event.skip;

    if (event.type === 'assert' || event.type === 'assertion-error') {
      ++this.asserts;
      ++this.localAsserts;
      event.skip && ++this.skipped;
      isFailed && ++this.failed;
      event.id = this.asserts + this.offset;
      typeof event.diffTime !== 'number' && (event.diffTime = event.time - this.time);
    } else {
      typeof event.diffTime !== 'number' && (event.diffTime = event.time - this.startTime);
    }

    // reporters read event.at / event.stackList for displayed failures (todo
    // included) — stack walking on passing assertions is wasted work
    if (event.fail && !event.skip) {
      if (
        event.type === 'assert' &&
        (event.operator === 'error' || event.operator === 'exception') &&
        typeof event.data?.actual?.stack == 'string'
      ) {
        event.stackList = getStackList(event.data.actual);
        event.at = event.stackList[0];
      }

      if (event.type === 'assertion-error' && typeof event.data?.error?.stack == 'string') {
        event.stackList = getStackList(event.data.error);
        event.at = event.stackList[0];
      }

      if (!event.at && typeof event.marker?.stack == 'string') {
        event.stackList = getStackList(event.marker);
        // JavaScriptCore drops the frame of a tail call, so the caller can be missing
        const frame = event.stackList
          .slice(typeof event.markerIndex == 'number' ? event.markerIndex : 1)
          .find(frame => !isNativeFrame(frame));
        event.at = frame && !isOwnFrame(frame) ? frame : this.#getDeclaration(event.test);
      }
    }

    if ((event.type === 'assert' || event.type === 'assertion-error') && event.data) {
      if (typeof event.expected != 'string' && event.data.hasOwnProperty('expected')) {
        event.expected = serialize(event.data.expected);
      }
      if (typeof event.expected == 'string') delete event.data.expected;
      if (typeof event.actual != 'string' && event.data.hasOwnProperty('actual')) {
        event.actual = serialize(event.data.actual);
      }
      if (typeof event.actual == 'string') delete event.data.actual;
      if (typeof event.error != 'string' && event.data.hasOwnProperty('error')) {
        event.error = serialize(event.data.error);
      }
      if (typeof event.error == 'string') delete event.data.error;
    }

    switch (event.type) {
      case 'end':
        this.matched += event.matched || 0;
        this.registered += event.registered || 0;
        break;
      case 'assert':
        if (isFailed && this.failOnce && !this.skip) event.stopTest = true;
        break;
      case 'bail-out':
        event.stopTest = true;
        for (const state of this) state.bailedOut = true;
        break;
    }

    if (event.stopTest) {
      if (!this.stopTest) {
        for (const state of this) {
          state.stopTest = true;
          // skip-marking an aggregator chain from a forwarded event poisons
          // counting of events still buffered in EventServer lanes
          if (!processed) state.skip = true;
        }
      }
    } else if (this.stopTest) {
      event.stopTest = true;
    }

    return event;
  }

  postprocess(event, suppressStopTest = false) {
    switch (event.type) {
      case 'assert':
        if (!suppressStopTest && event.stopTest && event.operator !== 'exception') {
          const stopTest = new StopTest('failOnce is activated');
          stopTest[signature] = signature;
          throw stopTest;
        }
        this.time = this.timer.now();
        break;
      case 'bail-out':
        if (suppressStopTest) return;
        const stopTest = new StopTest('bailOut is activated');
        stopTest[signature] = signature;
        throw stopTest;
    }
  }

  *[Symbol.iterator]() {
    for (let state = this; state; state = state.parent) yield state;
  }
}

export default State;
