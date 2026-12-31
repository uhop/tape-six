# Architecture

`tape-six` is a TAP-based unit testing library for modern JavaScript (ES6+). It has **zero runtime
dependencies** — only dev dependencies for type-checking, formatting, and browser automation. The
vendored `deep6` library is copied into the source tree at build time.

## Project layout

```
index.js              # Main entry point: auto-detects runtime, sets up reporter, exports test/hooks
index.d.ts            # TypeScript declarations for the full public API
package.json          # Package config; "tape6" section configures test discovery
bin/                  # CLI utilities (all directly executable)
├── tape6.js          # Dispatcher: detects runtime → imports tape6-node/bun/deno
├── tape6-node.js     # Node.js parallel test runner (worker threads)
├── tape6-bun.js      # Bun parallel test runner
├── tape6-deno.js     # Deno parallel test runner
├── tape6-seq.js      # Sequential in-process runner (no threads)
├── tape6-proc.js     # Subprocess runner: one child process per test file, all runtimes
├── tape6-server.js   # Pluggable test server CLI (thin shell over src/test-server.js)
└── tape6-runner.js   # Helper: returns paths to tape6-* executables
src/                  # Source code
├── test.js           # Core: test registration, execution, hooks, argument processing
├── test.d.ts         # Type declarations for test.js
├── Tester.js         # Tester class: all assert methods, embedded tests, utilities
├── OK.js             # Expression evaluator helper for eval(t.OK(...))
├── State.js          # Reporter state management (counters, hooks, nesting)
├── State.d.ts        # Type declarations for State.js
├── server.js         # HTTP server test fixtures: withServer/startServer/setupServer (internal; for tape-six-* siblings)
├── server.d.ts       # Type declarations for server.js
├── response.js       # HTTP response helpers: asText/asJson/asBytes/header/headers (internal)
├── response.d.ts     # Type declarations for response.js
├── test-server.js    # Embeddable test server: createTestServer/withTestServer (public)
├── test-server.d.ts  # Type declarations for test-server.js (incl. the plugin contract)
├── test-server/      # Test server internals
│   ├── adapter.js    # node req/res ⇄ WHATWG Request/Response bridge + iterable sugar
│   ├── registry.js   # PluginRegistry: normalization, longest-prefix routing, lifecycle
│   ├── control.js    # Control endpoints: /--files, /--run, /--results, /--code, /--tests, /--patterns, …
│   ├── guard.js      # The server's own names, and requests from pages of other sites
│   ├── results.js    # The latest result of each test file in each environment, as files
│   ├── code.js       # A hash of the project's files as they are now
│   ├── runs.js       # Runs `tape6` on the server's runtime for the web UI, one run at a time
│   ├── statics.js    # Static file serving (GET/HEAD only)
│   ├── certs.js      # TLS cert ladder for the h2 mode (env/config → openssl self-signed)
│   ├── trace.js      # Request trace logging + shared paint helpers
│   └── plugins/
│       └── echo.js   # The /--echo reference plugin
├── reporters/        # Output format implementations
│   ├── Reporter.js   # Base reporter class
│   ├── TapReporter.js    # TAP protocol output (default fallback)
│   ├── TTYReporter.js    # Colored terminal output (default for Node/Bun/Deno)
│   ├── JSONLReporter.js  # JSON Lines output (for machine consumption)
│   ├── TeeReporter.js    # Passes everything on, and lets another reporter hear it
│   ├── ProxyReporter.js  # Forwards events to a parent window (browser iframes)
│   └── MinReporter.js    # Minimal reporter
├── runners/          # Runtime-specific test worker implementations
│   ├── worker-body.js # Worker thread body, shared by node/, bun/, and deno/
│   ├── node/         # Node.js: TestWorker.js + worker.js (worker_threads)
│   ├── bun/          # Bun: TestWorker.js + worker.js
│   ├── deno/         # Deno: TestWorker.js + worker.js
│   ├── seq/          # Sequential: TestWorker.js + BypassReporter.js
│   └── proc/         # Subprocess: TestWorker.js (node:child_process, stdin control channel) + line/JSONL stream helpers
├── driver/           # Browser-driver kit (for tape-six-puppeteer / tape-six-playwright; .d.ts sidecars)
│   ├── bootstrap.js  # In-page harness text (browser-safe)
│   ├── TestWorker.js # Shared driver-worker base (extends EventServer; 4-member driver adapter)
│   └── cli.js        # runDriverCli: the whole driver-bin flow
├── utils/            # Shared utilities
│   ├── config.js     # CLI arg parsing, options, test discovery, reporter init
│   ├── config.d.ts   # Type declarations for config.js
│   ├── controlFetch.js    # Control-plane client: 3s deadline + scoped TLS trust ladder (for tape-six-* browser providers)
│   ├── controlFetch.d.ts  # Type declarations for controlFetch.js
│   ├── control-channel.js # Control plane, child side (proc transport): stdin terminate protocol
│   ├── name-filter.js     # `--filter` / `TAPE6_FILTER`: picks a file's top-level tests, reports a partial run
│   ├── name-filter.d.ts   # Type declarations for name-filter.js
│   ├── find-files.js # One entry of a file list → files, a folder, or a problem (the runtime's `fs.glob`)
│   ├── find-files.d.ts    # Type declarations for find-files.js
│   ├── capture-console.js  # Console capture for test output isolation
│   ├── makeDeferred.js    # Promise.withResolvers, with a fallback for older runtimes
│   ├── makeDeferred.d.ts  # Type declarations for makeDeferred.js
│   ├── timer.js      # Cross-runtime high-resolution timer
│   ├── timer.d.ts    # Type declarations for timer.js
│   ├── defer.js      # Cross-runtime microtask/macrotask defer
│   ├── environment.js     # This runtime and its computer
│   ├── report-to.js  # `--report-to`: sends each file's result to a tape6-server
│   ├── formatters.js # Value formatting for reporter output
│   ├── yamlFormatter.js   # YAML formatting for TAP diagnostics
│   ├── box.js        # Box drawing for TTY reporter
│   ├── sanitize.js   # String sanitization utilities
│   ├── close-run.js  # Reports the end of a run, and decides whether it failed
│   ├── results.js    # The latest result of each file, over any number of runs (no DOM)
│   ├── EventServer.js     # Event-based communication for workers
│   └── EventServer.d.ts   # Type declarations for EventServer.js
└── deep6/            # Vendored deep equality library (copied at build time, gitignored)
web-app/              # Browser test UI application
├── index.html        # Main HTML page
├── index.js          # Web app entry point: the address, the forms, and the runs
├── address.js        # What the page's query says, and how a change rewrites it (no DOM)
├── run-here.js       # Runs a list of files in this browser
├── run-there.js      # Runs a list of files on the server's runtime
├── environment.js    # The browser and its system, as `navigator` tells them (no DOM)
├── table.js          # Draws the stored results: test files by environments
├── view.js           # Draws the record: the verdict, the list of files, both layouts
├── report.js         # Draws one file's report from its events
├── compare.js        # Values as text, and the lines that differ (no DOM)
├── console.js        # Reports what a test's frame prints
├── dom.js            # Makes elements
└── TestWorker.js     # Browser worker (uses iframe isolation)
tests/                # Test files (test-*.js, test-*.mjs, test-*.cjs, test-*.ts)
wiki/                 # GitHub wiki documentation (git submodule)
vendors/              # Git submodules
└── deep6/            # deep6 source (copied to src/deep6/ at build time)
scripts/              # Build helper scripts
└── copyFolder.js     # Copies vendored deep6 into src/
skills/               # Agent Skills (agentskills.io) shipped to consumers via npm
└── write-tests/      # Skill for writing tape-six tests
```

## Core concepts

### Test lifecycle

1. User imports `test` from `tape-six` → `index.js` runs.
2. `index.js` auto-detects the runtime (Node/Deno/Bun/browser).
3. It selects and configures the appropriate reporter (TTY, TAP, JSONL, Proxy, or DOM).
4. `test()` calls register test functions into a queue.
5. The test runner (`testRunner` in `index.js`) executes queued tests sequentially, running hooks at
   the appropriate points.
6. Each test receives a `Tester` object with assert methods.
7. Results are reported via the configured reporter.

### Two main objects

- **`test()`** — registers test suites. Aliased as `suite()`, `describe()`, `it()`. Supports
  `test.skip()`, `test.todo()`, `test.asPromise()`.
- **`Tester`** — passed to test functions. Provides all assert methods (`ok`, `equal`, `deepEqual`,
  `throws`, `rejects`, etc.), embedded test methods (`t.test()`, `t.skip()`, `t.todo()`), hooks
  (`t.beforeAll()`, `t.afterAll()`, `t.beforeEach()`, `t.afterEach()`), and utilities (`t.plan()`,
  `t.comment()`, `t.any`). Extensible via `registerTesterMethod(name, fn)` from plugins; `Tester` is
  declared as an `interface` in `index.d.ts` so TS module-augmentation works naturally. Ambient
  integrations use `getTester()` (current `Tester` or `null`) and
  `Tester.reportAssertion({ok, message, marker, …})` to report into the running test; `index.js`
  installs an invariant host at `globalThis[Symbol.for('tape6.invariant.host.v1')]` for the
  `tape-six-invariant` package. It installs the host at module load, since that package looks for it
  once, when it is imported.

### Hooks

Hooks are scoped to their registration level:

- **Top-level**: `beforeAll()`, `afterAll()`, `beforeEach()`, `afterEach()` from `tape-six` affect
  top-level tests.
- **Nested**: `t.beforeAll()`, etc., on a `Tester` object affect that test's embedded tests.
- **Options**: hooks can also be passed in `TestOptions`.

### Reporters

| Reporter        | When used                                 | Format                  |
| --------------- | ----------------------------------------- | ----------------------- |
| `TTYReporter`   | Default for Node/Bun/Deno terminals       | Colored, human-readable |
| `TapReporter`   | When `TAPE6_TAP` is set, or as fallback   | TAP protocol            |
| `JSONLReporter` | When `TAPE6_JSONL` is set                 | JSON Lines              |
| `MinReporter`   | When `TAPE6_MIN` is set                   | Minimal output          |
| `ProxyReporter` | Browser iframes communicating with parent | Event forwarding        |

In the web UI, each run has a `TestWorker` and a `ProxyReporter` of its own, which hands its events
to `src/utils/results.js`. That record keeps the latest result of each file, and `web-app/view.js`
draws the page from it. It copies the fields it keeps, since an event's own objects would hold its
test's removed frame in memory.

A test's frame has a window of 1280 by 720 (`testFrameStyle` in `src/driver/bootstrap.js`), here and
in the drivers. It stays in view, transparent and drawn at a tenth of its size, because Firefox and
WebKit give no animation frames to a frame that is off the screen, and WebKit stops its timers.

The page hooks the console of each frame before the frame's scripts run, and reports what they print
as `console` events in the file's lane. A `srcdoc` frame calls `__tape6_pageConsole` itself, since
WebKit gives it a window of its own when it loads. A browser driver defines no such function and
reads the console by itself.

All reporters implement `report(event, suppressStopTest = false)`. The method:

1. Calls `this.state?.preprocess(event)` to update counters and enrich the event. A failure's
   location is the assertion's caller. When the stack has no caller outside tape-six, as after a
   timeout or a tail call in JavaScriptCore, it is the line that declared the test.
2. Handles the event (output, DOM updates, forwarding, etc.).
3. Calls `this.state?.postprocess(event, suppressStopTest)` to throw `StopTest` when `failOnce` is
   active and an assertion fails — unless `suppressStopTest` is `true`.

### CLI architecture

`tape6` (the main command) is a thin dispatcher:

```
tape6 → detects runtime → imports tape6-node / tape6-bun / tape6-deno
```

Each runtime-specific runner:

1. Reads configuration from `tape6.json` or `package.json`.
2. Resolves the list of files: names, folders, glob patterns, `@name` groups, and `!` exclusions,
   all in `resolvePatterns()`, which the test server and the browser drivers use too. A named file
   or group that doesn't exist throws a `FileListError`, and the run prints it and exits 1. When no
   file matches, it prints `noFilesMessage()` (the patterns, their source, and a hint for a quoted
   pattern) and exits 1.
3. Spawns worker threads to run test files in parallel.
4. Aggregates results and reports via the configured reporter.

With `--filter` or `TAPE6_FILTER`, `index.js` picks the tests of each file by name, and the file's
`end` event carries `matched` and `registered`. `State` adds them up, so the runner can report how
partial the run was, and fail it when nothing matched.

With `--report-to`, `src/utils/report-to.js` checks the server first: the project's name must be the
same, and another hash only marks the results. A `TeeReporter` then hands every event to the page's
own record of results (`src/utils/results.js`) beside the reporter, and each file's result is sent
as the page sends it.

`tape6-seq` runs tests sequentially in the same process (no workers).

`tape6-proc` spawns one child process per test file with `node:child_process` (on Bun and Deno too),
marked `TAPE6_CONTROL` and `TAPE6_JSONL`. The child is an ordinary test file run by `index.js`: it
reports JSONL lines tagged with a per-run prefix on stdout, and its stdin is the control channel. A
child that exits without its top-level `end` fails its file with the reason (exit code, signal,
timeout, or `exited mid-test`), unless a fail-once stop or a bail-out caused it; either way the
parent reports `terminated` to close the scopes the child left open. It replaced the separate
`tape-six-proc` package, whose 1.3.1 still imports `State.js`, `utils/EventServer.js`,
`utils/makeDeferred.js`, `utils/config.js`, `utils/timer.js`, and `test.js` from this package.

`tape6-server` serves files for browser-based testing and provides a web UI.

### Test server

`bin/tape6-server.js` is a thin CLI shell over `src/test-server.js`, which exports
`createTestServer()` (embeddable; `port: 0` gives parallel test files collision-free servers) and
`withTestServer()` (scoped wrapper). Request routing: reserved control endpoints (`/--files`,
`/--run`, `/--results`, `/--code`, `/--tests`, `/--patterns`, `/--importmap`, `/--plugins`) →
fixture plugins by longest URL prefix → static files (GET/HEAD only; plugins see all verbs).

`POST /--run` starts `bin/tape6.js` on the server's own runtime, in the root folder, and streams its
events as JSON lines: the runner prefixes them, and `runners/proc/` tells them from what tests
print. The server resolves the request's file list first and hands the runner names alone. The
page's disconnect stops the run (`SIGTERM`, then `SIGKILL` after the grace period). Only
`tape6-server` turns runs on; `createTestServer` leaves them off unless `runs` is `true`. A request
for a name that isn't the server's own gets a 403 before any routing (`guard.js`).

The page stores what each file reported once the file ends, wherever it ran:
`PUT /--results/ENVIRONMENT/FILE`, with an environment such as `firefox-linux`, or
`node-26-linux-x64-devbox` for a runtime (`src/utils/environment.js`). A result carries the
project's hash (`/--code`), taken before the run loads its first file, so an edit during a run can
make a result look old and never makes an old one look current. `createTestServer` keeps nothing
unless `results` is `true`, and a page in a frame stores nothing.

Plugins speak WHATWG `Request`/`Response` behind a small adapter (streamed bodies, `duplex: 'half'`
request streams, client disconnect wired to `request.signal`); `fetch` may return an (async)
iterable for streamed output (objects become JSONL), and `raw(req, res)` is the escape hatch on raw
Node objects. Registration is static (`tape6.server.plugins` config + `--plugin`) and dynamic
(`PUT`/`DELETE /--plugins`, contained to rootFolder-relative modules; `--no-remote-plugins`
disables). `--h2` switches to `http2.createSecureServer({allowHTTP1: true})` with a cert ladder
(`TAPE6_CERT`/`TAPE6_KEY` → cached openssl self-signed) — Node-only server mode, needed for browser
`fetch()` upload streaming (Chromium, h2/h3-only). For the plugin contract, see the wiki's
[tape6-server page](https://github.com/uhop/tape-six/wiki/Utility-%E2%80%90-tape6%E2%80%90server).

The client half of the control plane ships as `src/utils/controlFetch.js` (`createControlFetch`,
`isProtocolMismatch`): every control request carries a 3s hard deadline (a dying listener can accept
and never answer), and `https:` requests walk a TLS trust ladder scoped to control requests only —
`TAPE6_CERT` pinned as CA, else the cached self-signed cert (`node_modules/.cache/tape6/cert.pem`,
written by `certs.js`), else relaxed verification. The endpoints and the cert-cache location are
core's contract; the `tape-six-*` browser providers import this client instead of hand-mirroring it.

### Browser-driver kit

Everything the driver-backed browser providers (`tape-six-puppeteer`, `tape-six-playwright`) share
lives in core; a provider keeps only a four-member driver adapter (`supportedBrowsers`,
`launchBrowser`, `newContext`, `pageErrorEvent`) plus its bin identity. Three modules:
`src/driver/bootstrap.js` (browser-safe in-page harness text: srcdoc / URL forms, the `__tape6_*`
globals, the `tape6-terminate` message shape), `src/driver/TestWorker.js` (extends `EventServer`;
the per-task BrowserContext + Page lifecycle driven by the page `close` event, iframe injection,
cooperative drain + `graceTimeout` force-kill), and `src/driver/cli.js` (`runDriverCli` — the whole
driver-bin flow; it self-launches this package's own `bin/tape6-server.js` for `--start-server`). A
driver puts what it exposes into every frame, so the kit exposes its functions under names of its
own and defines `__tape6_reporter` and `__tape6_error` in the page's top window alone: the test's
frame finds them in its parent, as in the web UI, and a frame inside the test doesn't. Core tests
the kit with a fake driver (`tests/cli/`); real browsers are exercised by the providers' own suites.

### Worker control channel

`EventServer` is the base of every runner's `TestWorker`. Beyond the data plane (worker → reporter
events) it owns a one-command control plane (runner → worker `terminate`), exposed as
`destroyTask(id, reason)` where `reason` is `done` (the task finished), `failOnce` (a worker hit
failOnce / bail — stop the rest), or `timeout` (the optional per-file deadline, env
`TAPE6_WORKER_TIMEOUT`, ran out; it counts from the file's first report). The worker drains
cooperatively — `Reporter.terminate()` arms `stopTest` and fires the abort signal so the running
test unwinds and its cleanup hooks run — and is force-killed where the transport allows after
`TAPE6_GRACE_TIMEOUT` ms. A `StopTest` thrown in a callback, outside the body's promise chain,
reaches the top level, where `index.js` catches it and calls `abandonTests()`: `runTests` stops
waiting for the bodies in flight and ends them, as it does for a body past its `timeout`. Reports an
abandoned body makes after its `end` carry `LATE (from "<test name>"): `. A killed worker sends
nothing more, so the parent stands in for it: it calls `close(id)` itself (nothing else will, and an
unclosed task means the run never completes), and reports a `terminated` event so
`Reporter.onTerminated` unwinds the scopes the worker left open. A `timeout` is the file's own
failure however its worker stops: `EventServer` reports `Terminated after <n>ms` once, before the
event that closes the file, and clears the `stopTest` marks the terminate leaves on that worker's
events, so a deadline stops the run only under failOnce. Before the first report a start limit runs
instead (`TAPE6_WORKER_START_TIMEOUT`, 30 s by default): at its end `EventServer` opens the file's
scope, reports `No tests started in <n>ms`, and closes the task, which tears the worker down with no
drain. A transport that prepares a page first overrides `armsStartLimit` and calls
`armStartLimit(id)` once the page is ready. Scope events (`test`, `end`, `terminated`) are dropped
once their file has ended or its task has closed, since a killed worker can still deliver what it
queued and a page reports until it closes, while any other late event still counts. `close` is
idempotent (`closedTasks`), and completion flushes any events still buffered in a retained lane
rather than dropping them. On the hub side, `State.preprocess` stamps events `processed: true` on
first touch; an aggregating reporter counts pre-stamped worker events by their own flags, so a
terminated sibling's early-delivered `stopTest` cannot skip-poison the hub chain and mask a
still-buffered failure as skipped. The in-tree proc runner (`src/runners/proc/`) implements it over
the child's stdin, and each `tape-six-*` provider implements the same contract for its own
transport.

Every runner, the drivers, and the web UI end a run with `closeRun` (`src/utils/close-run.js`). It
fails a run whose own scope is not the only open one, since a file that broke the order can hide a
failure.

How each transport asks a worker to stop, and what it does when the grace period runs out:

| Worker                               | Request                                   | After the grace period                                                                |
| ------------------------------------ | ----------------------------------------- | ------------------------------------------------------------------------------------- |
| `tape6`: a worker thread             | A message                                 | Calls `worker.terminate()`                                                            |
| `tape6-seq`: the same process        | `Reporter.terminate()`                    | Nothing: the test shares the runner's process                                         |
| `tape6-proc`: a subprocess           | A line on the child's stdin, then its end | Sends `SIGTERM`, then `SIGKILL` after another grace period                            |
| A page under Puppeteer or Playwright | A `tape6-terminate` message               | The driver closes the page's context                                                  |
| A page of the web UI                 | A `tape6-terminate` message               | Removes the frame and closes its file. A script that never yields blocks the page too |

A test that the run stops before its end is neither passed nor failed. Its worker sets
`State.stopped`, which goes up to the enclosing tests and the file, and their `end` events carry
`stopped: true`. A file with tests that never started counts too. For a killed worker,
`Reporter.onTerminated` marks the scopes that it closes. The terminal shows `■ STOPPED`, and the web
UI `■`; an event's `fail` wins over `stopped`.

A `tape6-proc` child stays alive after its last event until its stdin closes, so the runner has read
the whole report before the child exits. When the runner dies, the closed stdin asks the child to
stop, and a watchdog ends a child that hangs.

### Deep equality

The `deep6` library (vendored via git submodule) provides:

- `equal(a, b)` — recursive strict deep equality.
- `match(a, b)` — structural pattern matching with wildcard support (`t.any`).

It is copied from `vendors/deep6/src/` to `src/deep6/` at build time (`npm run build`).

## Module dependency graph (simplified)

```
index.js ← src/test.js ← src/Tester.js
               ↑               ↑
          src/State.js    src/OK.js
               ↑               ↑
        src/reporters/*   src/deep6/*

bin/tape6.js → bin/tape6-node.js → src/runners/node/TestWorker.js
             → bin/tape6-bun.js  → src/runners/bun/TestWorker.js
             → bin/tape6-deno.js → src/runners/deno/TestWorker.js

bin/tape6-seq.js → src/runners/seq/TestWorker.js

bin/tape6-proc.js → src/runners/proc/TestWorker.js → a child process per test file (reports through index.js)

bin/tape6-server.js → src/test-server.js → src/test-server/* (adapter, registry, control, statics, certs, trace)
                                         → src/server.js (startServer)

src/utils/config.js ← (used by all bin/* runners for test discovery)
src/utils/find-files.js ← (used by config.js to look up one entry of a file list)
src/utils/controlFetch.js ← (control-plane client; imported by tape-six-puppeteer / tape-six-playwright)
src/driver/bootstrap.js ← (in-page harness text; browser-safe)
src/driver/TestWorker.js ← (shared driver-worker base; extends EventServer)
src/driver/cli.js ← (shared driver-bin flow; imported by the browser providers)
```

## Testing

- **Framework**: tape-six tests itself
- **Run all**: `npm test` (parallel workers)
- **Run single file**: `node tests/test-<name>.js`
- **Run with Bun**: `npm run test:bun`
- **Run with Deno**: `npm run test:deno`
- **Run sequentially**: `npm run test:seq`
- **Run sequentially (Bun)**: `npm run test:seq:bun`
- **Run sequentially (Deno)**: `npm run test:seq:deno`
- **TypeScript check**: `npm run ts-check`
- **Lint**: `npm run lint` (Prettier check)

## Import paths

```js
// Main API (for test authors)
import test from 'tape-six';
import {test, beforeAll, afterAll, beforeEach, afterEach} from 'tape-six';
import {describe, it} from 'tape-six';

// CommonJS
const {test} = require('tape-six');
```
