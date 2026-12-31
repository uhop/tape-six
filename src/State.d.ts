import type {Timer} from './utils/timer.js';

/** Marker property stamped on tape-six-owned errors and serialized specials. */
export const signature: string;

/** Thrown to unwind a test when `failOnce` or a bail-out fires. Detect with `isStopTest`. */
export class StopTest extends Error {
  constructor(...args: ConstructorParameters<typeof Error>);
}

/**
 * `true` for `StopTest` instances, including cross-realm copies revived from
 * serialized events (matched structurally via the `signature` marker).
 */
export const isStopTest: (error: unknown) => boolean;

/** Structural check for `node:assert`-style `AssertionError` objects (any realm). */
export const isAssertionError: (error: unknown) => boolean;

/** Extract the `at ...` frames of an error stack as trimmed strings. */
export const getStackList: (error: {stack: string}) => string[];

/** Display-ready error chain extracted from a serialized error. */
export interface ErrorChain {
  /** `Name: message` labels for the `cause` chain, outermost to root. */
  causes: string[];
  /** `Name: message` labels for `AggregateError`-style members from every link. */
  errors: string[];
  /** Stack frames of the deepest `cause` that has a stack, or `null`. */
  causeStack: string[] | null;
}

/** Walk a parsed serialized error (`event.actual` / `event.error`) into a display chain; `null` when there is nothing to unchain. */
export const getErrorChain: (value: unknown) => ErrorChain | null;

/** A test event routed through the reporter pipeline — a loose bag. See TESTING.md. */
export type TestEvent = {[key: string]: unknown};

export type Hook = () => void | Promise<void>;

export interface StateOptions {
  name?: string;
  test?: number;
  time?: number;
  skip?: boolean;
  todo?: boolean;
  failOnce?: boolean;
  timer?: Timer;
}

/**
 * Per-test bookkeeping node: assert/skip/fail counters, inherited flags
 * (`skip`, `todo`, `failOnce`), hook queues, and the abort controller backing
 * `t.signal`. States chain via `parent`; iterating a state walks that chain
 * from the innermost out.
 */
export class State {
  constructor(parent: State | null | undefined, options: StateOptions);

  parent: State | null | undefined;
  name: string;
  test: number;
  /** Captured where the test was declared: the location of a failure that has none of its own. */
  marker: Error | null;
  skip: boolean | undefined;
  todo: boolean | undefined;
  failOnce: boolean | undefined;
  /** The parent's assert count at creation — offsets this state's assert ids. */
  offset: number;
  asserts: number;
  skipped: number;
  failed: number;
  /** Direct assertions in this state only — `t.plan()`'s comparison basis. */
  localAsserts: number;
  /** Under a name filter: the top-level tests whose names matched, and all of them. */
  matched: number;
  registered: number;
  stopTest: boolean;
  /**
   * Set on every state in the chain by a `bail-out`. A bail-out aborts the run
   * without failing an assertion, so `failed` stays 0 — reporters and exit-code
   * checks must consult this too, or an aborted run reports success.
   */
  bailedOut: boolean;
  /** `true` when the run stopped this test before its end, or a test inside it. */
  stopped: boolean;
  timer: Timer;
  startTime: number;
  time: number;
  abortController: AbortController;

  beforeAll: Hook[];
  afterAll: Hook[];
  beforeEach: Hook[];
  afterEach: Hook[];
  isBeforeAllUsed: boolean;
  /** Set when a `beforeAll` hook threw: no test of this scope runs then. */
  isBeforeAllFailed: boolean;

  /** Aborted when the test ends — backs `t.signal`. */
  get signal(): AbortSignal;
  abort(): void;
  dispose(): void;

  /** Roll this state's counters up into the parent. */
  updateParent(): void;

  runBeforeAll(): Promise<void>;
  runAfterAll(): Promise<void>;
  runBeforeEach(): Promise<void>;
  runAfterEach(): Promise<void>;

  /** Normalize an event: counters, ids, timing, stack extraction, stop propagation. */
  preprocess(event: TestEvent): TestEvent;
  /** Throws `StopTest` when the (pre-processed) event demands a stop, unless suppressed. */
  postprocess(event: TestEvent, suppressStopTest?: boolean): void;

  /** Walk this state and its ancestors, innermost first. */
  [Symbol.iterator](): IterableIterator<State>;
}

export default State;
