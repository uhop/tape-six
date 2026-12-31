/**
 * Teardown reason delivered to `destroyTask`:
 * - `'done'` — the task finished, or reached its start limit; tear its worker down now.
 * - `'failOnce'` — stop / bail-out: abort an in-flight task.
 * - `'timeout'` — the per-file deadline (`workerTimeout`) fired.
 *
 * Any reason but `'done'` means: drain cooperatively (let cleanup run),
 * then force-kill after `graceTimeout` where the transport allows.
 */
export type DestroyReason = 'done' | 'failOnce' | 'timeout';

/**
 * A test event routed to the reporter. `type` / `test` are the protocol
 * spine (declared — sisters branch on them); the rest is a loose bag
 * (`name`, `marker`, `operator`, `fail`, `data`, ...). See TESTING.md.
 */
export type TestEvent = {type: string; test?: number; [key: string]: unknown};

/**
 * The reporter surface `EventServer` needs. Structural — every tape-six
 * reporter satisfies it.
 */
export interface EventServerReporter {
  report(event: TestEvent, suppressStopTest?: boolean): void;
  // no index signature: class-typed states (`State`) have none and must remain assignable;
  // declared keys = the State-owned surface sisters read (proc: `failed`)
  state?: {stopTest?: boolean; failed?: number} | null;
}

/** Default `startTimeout` in ms. */
export const DEFAULT_START_LIMIT: number;

/**
 * Options consumed by the base class. Runners pass their own keys through
 * (`flags`, `importmap`, `serverUrl`, `browser`, ...) — hence the index
 * signature; `any`, not `unknown`, so checked-JS siblings read pass-through
 * keys without casts (2026-07-10 decision, applies to all sidecar bags).
 */
export interface EventServerOptions {
  /**
   * Cooperative-drain window in ms before a force-kill (default: 5000).
   * CLI runners inject `TAPE6_GRACE_TIMEOUT` via `getOptions()`.
   */
  graceTimeout?: number;
  /**
   * How long in ms a file has to report its first test (default: 30000). CLI
   * runners inject `TAPE6_WORKER_START_TIMEOUT` via `getOptions()`.
   */
  startTimeout?: number;
  /**
   * Per-file deadline in ms, counted from the file's first report; unset or 0
   * disables it. CLI runners inject `TAPE6_WORKER_TIMEOUT` via `getOptions()`.
   */
  workerTimeout?: number;
  [key: string]: any;
}

/**
 * Base class for test-worker drivers (the parallel, seq, and proc runners and
 * the `tape-six-puppeteer` / `tape-six-playwright` siblings).
 *
 * Two planes: DATA (worker → reporter — the `report()`/`close()`
 * event-ordering machinery) and CONTROL (reporter/runner → worker — a
 * single `terminate` delivered per transport by `destroyTask`). See
 * ARCHITECTURE.md § Worker control channel.
 *
 * Subclasses implement the two transport hooks: `makeTask` and
 * `destroyTask`.
 */
export class EventServer {
  constructor(reporter: EventServerReporter, numberOfTasks?: number, options?: EventServerOptions);

  reporter: EventServerReporter;
  numberOfTasks: number;
  options: EventServerOptions;

  /** Drain window in ms before a force-kill; see `EventServerOptions.graceTimeout`. */
  graceTimeout: number;
  /** Start limit in ms; see `EventServerOptions.startTimeout`. */
  startTimeout: number;
  /** Per-file deadline in ms; 0 = off; see `EventServerOptions.workerTimeout`. */
  workerTimeout: number;
  /**
   * Set on the first stop / bail-out signal; every in-flight task then gets
   * `destroyTask(id, 'failOnce')`. Tasks that finish starting later must
   * check it themselves (a just-created worker can miss the sweep).
   */
  stopRequested: boolean;

  /** Completion hook: called once when the last task closes. Assigned by runners. */
  done?: () => void;

  // DATA-plane bookkeeping — not a consumer surface.
  totalTasks: number;
  fileQueue: string[];
  passThroughId: string | null;
  retained: Record<string, TestEvent[]>;
  readyQueue: TestEvent[][];
  liveTasks: Set<string>;
  /** Ids `close()` has already finalized; makes a second `close(id)` a no-op. */
  closedTasks: Set<string>;
  /** A task has one running limit: its start limit, then its deadline. */
  deadlineTimers: Record<string, ReturnType<typeof setTimeout>>;
  /**
   * Ids stopped by their own start limit or deadline. The base class reports
   * the one failure each owes, so a transport reports none of its own for them.
   */
  timedOutTasks: Set<string>;

  /** DATA plane: forward one worker event, preserving per-task ordering. */
  report(id: string, event: TestEvent): void;
  /**
   * DATA plane: a task's stream ended — release its retained events, start
   * the next queued file, and call `destroyTask(id, 'done')`.
   */
  close(id: string): void;

  /**
   * `true` in a transport that has a page to prepare: the start limit then
   * waits for its `armStartLimit()` call. `false` arms it with the task.
   */
  readonly armsStartLimit: boolean;
  /** Start the limit on a task's first report; a no-op once the task has reported. */
  armStartLimit(id: string): void;

  /**
   * DATA plane: report a file that failed to load, before any of its own events. It opens and
   * closes the file's scope, and leaves `close(id)` to the transport.
   */
  reportLoadFailure(id: string, fileName: string, error: unknown): void;

  /** Start a worker for `fileName` now if a slot is free, else queue it. */
  createTask(fileName: string): void;
  /** `createTask` every file. */
  execute(files: string[]): void;
  /** End the run early: drain the files that run, and start no other. */
  stop(): void;

  /**
   * Transport hook: start a worker for `fileName` and return its task id.
   * The base implementation is a no-op returning `undefined`.
   */
  makeTask(fileName: string): string | null | undefined;
  /**
   * Transport hook (CONTROL plane): deliver `terminate` to one worker.
   * The base implementation is a no-op; see `DestroyReason` for the
   * expected teardown semantics.
   */
  destroyTask(id: string, reason?: DestroyReason): void;
}

export default EventServer;
