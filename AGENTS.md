# AGENTS.md — tape-six

> `tape-six` is a TAP-based unit testing library for modern JavaScript (ES6+). It works in Node,
> Deno, Bun, and browsers. It runs ES modules natively and supports TypeScript without
> transpilation.

For project structure, module dependencies, and the architecture overview see
[ARCHITECTURE.md](./ARCHITECTURE.md). For detailed usage docs and API references see the
[wiki](https://github.com/uhop/tape-six/wiki). The design documents left the repository once they
were built: read them
[at commit `27f2507`](https://github.com/uhop/tape-six/tree/27f25073c4c7e671ca3b4851624d4ea1c3f2a289/dev-docs).
They are history, and the code, `ARCHITECTURE.md`, and the wiki are current.

## Setup

This project uses git submodules:

```bash
git clone --recursive https://github.com/uhop/tape-six.git
cd tape-six
npm install
npm run build
```

`npm run build` copies files from the `vendors/deep6` submodule into `src/deep6/` (which is
gitignored).

## Commands

- **Install:** `npm install`
- **Build:** `npm run build` (copies deep6 dependency from submodule)
- **Test (Node):** `npm test` (runs `tape6 --flags FO`)
- **Test (Bun):** `npm run test:bun`
- **Test (Deno):** `npm run test:deno`
- **Test sequential (Node):** `npm run test:seq`
- **Test sequential (Bun):** `npm run test:seq:bun`
- **Test sequential (Deno):** `npm run test:seq:deno`
- **Test in subprocesses (Node):** `npm run test:proc`
- **Test in subprocesses (Bun):** `npm run test:proc:bun`
- **Test in subprocesses (Deno):** `npm run test:proc:deno`
- **Start browser test server:** `npm start` (runs `tape6-server --trace` on port 3000)
- **Lint:** `npm run lint` (Prettier check)
- **Lint fix:** `npm run lint:fix` (Prettier write)
- **TypeScript check:** `npm run ts-check`

## Project structure

```
tape-six/
├── index.js          # Main entry point, exports test, hooks, aliases
├── index.d.ts        # TypeScript definitions for the full public API
├── package.json      # Package config; "tape6" section configures test discovery
├── bin/              # CLI utilities: tape6, tape6-server, tape6-node, tape6-bun, tape6-deno, tape6-seq, tape6-proc
├── src/              # Source code
│   ├── test.js       # Core test registration and execution
│   ├── Tester.js     # Tester class with all assert methods
│   ├── OK.js         # Expression evaluator helper
│   ├── State.js      # Reporter state management
│   ├── server.js     # HTTP server test fixtures: withServer/startServer/setupServer (internal; for tape-six-* siblings)
│   ├── response.js   # HTTP response helpers: asText/asJson/asBytes/header/headers (internal)
│   ├── test-server.js # Embeddable test server: createTestServer/withTestServer + plugin contract
│   ├── test-server/  # Test server internals (adapter, registry, control, statics, certs) + plugins/echo.js
│   ├── reporters/    # TAP, TTY, JSONL, Proxy, DOM reporters
│   ├── runners/      # Test runners: node, bun, deno (worker threads), seq (in-process), proc (subprocesses)
│   ├── driver/       # Browser-driver kit for tape-six-puppeteer / tape-six-playwright
│   ├── utils/        # Timers, console capture, defer, etc.
│   └── deep6/        # Copied from vendors/deep6 at build time (gitignored)
├── web-app/          # Browser test UI application
├── tests/            # Test files (test-*.js, test-*.mjs, test-*.cjs, test-*.ts)
├── wiki/             # GitHub wiki documentation (submodule)
├── vendors/          # Git submodules (deep6)
├── skills/           # Agent Skills (agentskills.io) shipped to consumers via npm
└── scripts/          # Build helper scripts
```

## Code style

- **ES modules** throughout (`"type": "module"` in package.json).
- **No transpilation** — code runs directly in all target runtimes.
- **Prettier** for formatting (see `.prettierrc`).
- Semicolons are enforced by Prettier (default `semi: true`).
- Imports at the top of files, using `import` syntax.
- The package name is `tape-six` but internal names, environment variables, and public names use
  `tape6` (e.g., `TAPE6_FLAGS`, `tape6` CLI).
- **No narrating comments** — comments are short _why_-markers only (a non-trivial
  decision/constraint, an algorithm reference, or required JSDoc), never a restatement of _what_ the
  code does.

## Architecture

- `index.js` is the main entry point. It auto-detects the runtime (Node/Deno/Bun/browser), selects
  the appropriate reporter, and starts the test runner.
- `test()` function registers test suites. It is also aliased as `suite()`, `describe()`, and
  `it()`.
- The `Tester` object is passed to test functions and provides all assert methods.
- `Tester` is extensible via `registerTesterMethod(name, fn)` (idempotent for same `fn`, throws on
  collision with a different `fn`). Plugins live in their own packages and are imported per test
  file. The built-in `t.OK()` evaluator (`src/OK.js`) is the in-tree worked example.
- Ambient integrations resolve the current test with `getTester()` (innermost running `Tester`, or
  `null` outside a test) and report through
  `Tester.reportAssertion({ok, message?, marker?, operator?, expected?, actual?})` — a
  marker-preserving assertion primitive whose `marker` keeps the source location at the caller.
  `index.js` installs an invariant host at `globalThis[Symbol.for('tape6.invariant.host.v1')]` for
  the zero-dependency `tape-six-invariant` package.
- Tests are TAP-compatible and can output TAP, TTY (colored), or JSONL formats.
- `tape6` CLI runs test files in parallel using worker threads. `tape6-seq` runs them sequentially
  in-process. `tape6-proc` runs each file in its own subprocess (`node:child_process` on all three
  runtimes) and drives the child over a stdin control channel; it replaced the separate
  `tape-six-proc` package, whose 1.3.1 still imports `State.js`, `utils/EventServer.js`,
  `utils/makeDeferred.js`, `utils/config.js`, `utils/timer.js`, and `test.js` from this package, so
  keep those modules and the names it imports from them.
- Runner ↔ worker **control channel** (`EventServer.destroyTask`): `failOnce`/bail-out stop
  in-flight workers (not just new scheduling). A task runs under one limit at a time: a start limit
  (`TAPE6_WORKER_START_TIMEOUT`, default 30 s) until its file's first report, then an optional
  deadline (`TAPE6_WORKER_TIMEOUT`, default 0/off) that stops a hung worker. A file stopped at its
  start limit is torn down with no drain, since no test has run. Workers drain cooperatively before
  a force-kill after `TAPE6_GRACE_TIMEOUT` ms (default 5000). A test body is abandoned at its
  `timeout` and when a `StopTest` escapes it to the top level (`abandonTests()`), never at the stop
  itself, so a body stopped at its own assert runs its `finally` before `afterAll`. A force-kill
  must finalize the task on the parent side — `close(id)` and a `terminated` event to unwind the
  scopes the worker left open — or the run exits 0 with the failure still buffered. A deadline is
  its file's own failure: `EventServer` reports it once, however the worker stops, and it stops the
  run only under `failOnce`. See [ARCHITECTURE.md](./ARCHITECTURE.md) § Worker control channel.
- Browser tests use `tape6-server` which serves files and a web UI. It is pluggable: fixture plugins
  mount under URL prefixes with a WHATWG `fetch(request) → Response | (async) iterable | undefined`
  contract (static config `tape6.server.plugins` / `--plugin`, or `PUT /--plugins` at runtime), and
  the core is embeddable via `createTestServer({port: 0})` from `src/test-server.js`; `--h2` serves
  HTTP/2 (Node-only). See [ARCHITECTURE.md](./ARCHITECTURE.md) § Test server. For automated browser
  testing see [tape-six-puppeteer](https://www.npmjs.com/package/tape-six-puppeteer) and
  [tape-six-playwright](https://www.npmjs.com/package/tape-six-playwright).
- The `deep6` dependency is vendored via git submodule and copied into the source tree at build
  time.

## Writing tests

```js
import test from 'tape-six';

test('example', t => {
  t.ok(true, 'truthy');
  t.equal(1 + 1, 2, 'math works');
  t.deepEqual([1, 2], [1, 2], 'arrays match');
});
```

- Test files should be directly executable: `node tests/test-foo.js`
- Test file naming convention: `test-*.js`, `test-*.mjs`, `test-*.cjs`, `test-*.ts`, `test-*.mts`,
  `test-*.cts`.
- Tests are configured in `package.json` under the `"tape6"` section.
- **The runtime matrix is not an engine matrix.** `test` / `test:bun` / `test:deno` all produce
  V8-shaped `error.stack` (message line + `    at …`): Node and Deno are V8, and Bun runs
  JavaScriptCore but mimics V8's `Error.stack` — `Error.captureStackTrace` included — for Node
  compatibility. The other format, `name@url:line:col`, comes only from a browser host
  (Safari/Epiphany on the same JSC, Firefox on SpiderMonkey), and the browser suite is normally run
  on headless Chrome, which is V8 again. So **no CLI gate can catch stack-format bugs** —
  `getStackList` parsed only V8 frames until 2026-08-16, which silently stripped every failure's
  location, stack block and cause stack on Firefox and WebKit. Anything that parses `error.stack`
  needs fixtures: `tests/test-stack-parsing.js` carries real captures per host and is the only gate
  covering the non-V8 branch.
- For step-by-step guidance see `skills/write-tests/` and `skills/run-tests/` (also mirrored under
  `.claude/skills/` for in-repo work).

## Key conventions

- Do not add dependencies unless absolutely necessary — the library is intentionally minimal.
- All public API is exported from `index.js` and typed in `index.d.ts`. Keep them in sync.
- `index.js` is the only public API surface. Beyond it, the `./*` wildcard in `package.json#exports`
  exposes the rest of `src/` (imported with an explicit `.js` extension, e.g. `tape-six/server.js`).
  That surface exists for the sibling `tape-six-*` packages — there are no external consumers by
  design. TypeScript resolves each `.d.ts` sidecar by adjacency plus the `// @ts-self-types`
  directive at the top of every source file, so no per-entry `exports` condition is needed; a new
  internal module needs only a `src/<name>.js` + `src/<name>.d.ts` pair.
- All Node built-in imports use the `node:` protocol prefix (`node:http`, `node:fs`, `node:events`).
  Required for forward compatibility with Bun, Deno, and future runtimes.
- Wiki documentation lives in the `wiki/` submodule. Use the `document-wiki-page` skill for
  documentation generation guidelines.
- Environment variables use the `TAPE6_` prefix.
- Browser integration exposes `__tape6_reportResults` for automation tools.
