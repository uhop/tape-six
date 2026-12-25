---
name: write-tests
description: Write or update tape-six tests for a module or feature. Use when asked to write tests, add test coverage, or create test files in this repo.
---

# Write Tests

Write or update tape-six tests for a module or feature in this repository.

## Notes

- This is the tape-six source repository — tests import from `../index.js` (relative), not from `tape-six` (the consumer-facing form lives in `skills/write-tests/SKILL.md`).
- Test files live in `tests/`. Naming: `test-*.js`, `test-*.mjs`, `test-*.cjs`, `test-*.ts`, `test-*.mts`, `test-*.cts`.
- TypeScript runs natively (Node 22+, Deno, Bun) — no transpilation.
- Default `tape6` runner uses worker threads. `tape6-seq` runs sequentially in-process — easier to debug.
- `tape-six` catches `AssertionError` automatically, so Chai or `node:assert` work inside tests if useful.

## What makes a test worth keeping

A test is worth keeping when it fails on wrong code. Check each test against these rules:

- Take the expected behavior from the documentation and the stated contract of the code. A test written from the implementation certifies its bugs too. When a test contradicts the docs, fix the test.
- A test for a fix fails on the code before the fix. Run it there and see it fail first.
- Write the expected value out, or derive it another way. A value computed by the code under test agrees with every bug in that code.
- Check a value or a relation. Printing output, or checking that a call ran, passes on wrong code too.
- If the test would still pass with every function under test returning `undefined`, rewrite it.
- Test the usage the API supports. A test of an unsupported call pins behavior the docs leave open.
- Prefer the real thing: a browser for browser code, a local server, a temporary directory, a short real timeout, or a value passed in as an argument. A fake is often incomplete, and it can break code that you didn't mean to test. When you must fake something, replace only that one function, and restore it before the test ends.
- Reproduce a hard bug in a scratch harness outside the suite, then commit the smallest test that fails without the fix.

## Steps

1. Read `TESTING.md` for the full API reference and patterns.
2. Identify the module or feature to test. Read its source (`src/...`) to understand the API.
3. Create or update the test file in `tests/test-<name>.js` (or `.ts` / `.cjs`):
   - **ESM** (`.js`): `import test from '../index.js'`. Import the module under test with a relative path.
   - **CJS** (`.cjs`): `const {test} = require('../index.js')`. If the module under test uses top-level `await`, use `await import()` inside async tests instead.
   - One top-level `test()` per logical group; embedded `await t.test()` for sub-cases. Always `await` embedded tests.
   - Use `t.beforeEach`/`t.afterEach` for shared setup/teardown; `t.beforeAll`/`t.afterAll` (aliases `t.before`/`t.after`) for one-shot fixtures.
   - Cover normal operation, edge cases, and error conditions.
   - All `msg` arguments are optional but recommended for clarity.
4. **Pick the right assertion:**
   - Primitives: `t.equal(a, b)` (strict: `===`, except that `NaN` equals `NaN`). Use `t.deepEqual(a, b)` for objects/arrays.
   - Truthiness: `t.ok(value)`, `t.notOk(value)`.
   - Errors: `t.error(err)` asserts `err` is falsy (callback-style "no error").
   - Sync throws: `t.throws(fn)`, `t.doesNotThrow(fn)`.
   - Async: `await t.rejects(promise)`, `await t.resolves(promise)`.
   - Strings: `t.matchString(str, /re/)`, `t.doesNotMatchString(str, /re/)`.
   - Structural: `t.match(actual, pattern)` / `t.doesNotMatch(actual, pattern)` for partial object matching (uses deep6 `match()`).
5. **Match error/value shape** (`throws` / `rejects` / `resolves` accept an optional matcher as the second arg):
   ```js
   t.throws(() => parse(''), TypeError); // Error subclass
   t.throws(() => parse(''), /unexpected end/); // RegExp on error.message
   t.throws(
     () => parse(''),
     e => e.code === 'EPARSE'
   ); // predicate
   await t.rejects(fetchData(), /404/);
   await t.resolves(readConfig(), {strict: true}); // deep6 object pattern on the resolved value
   ```
   A string second arg is still treated as the message for backward compatibility. Code can throw any value and reject with any value, not only an `Error`; the matcher sees it as is. An object pattern requires every key it names and doesn't match a class instance, such as an `Error`: check instances by class, RegExp, or predicate. `t.throws` returns the thrown value, and `t.rejects` and `t.resolves` resolve to the reason or the value, so further checks can follow, each reported on its own: `const e = await t.rejects(p); t.equal(e?.code, 'ENOENT');` (the value is `undefined` when the assertion failed).
6. **Wildcards in deep equality** — use `t.any` (alias `t._`) inside expected values to skip non-deterministic fields:
   ```js
   t.deepEqual(result, {id: t.any, name: 'Alice', createdAt: t.any});
   ```
7. **Async cancellation** — `t.signal` is an `AbortSignal` that fires when the test ends, times out, or is stopped. Pass it to long-running async work so it cancels cleanly:
   ```js
   test('aborts on test end', async t => {
     const res = await fetch(url, {signal: t.signal});
     t.equal(res.status, 200);
   });
   ```
8. **Test options** — `test(name, options, fn)` accepts `{timeout, skip, todo, before, after, beforeAll, afterAll, beforeEach, afterEach}`. Use `timeout` (ms) for tests with bounded async work; when exceeded, the test fails, `t.signal` fires, and the run stops waiting for it. An assert made after the test ended is labeled `LATE (from "<test name>"): `.
9. **Misc:**
   - `test.skip(name, fn)` / `test.todo(name, fn)` — `skip` doesn't run; `todo` runs but failures don't fail the suite.
   - `t.comment(msg)` — emit a TAP comment line.
   - `t.skipTest(...args, msg)` — stands in for one assertion: reports it as skipped and does nothing else. To skip an assertion for now, rename it: `t.skipTest(a, b, 'msg')` in place of `t.equal(a, b, 'msg')`. The test goes on, and functions passed to it are not run.
   - `t.bailOut(msg)` — stop the entire run (catastrophic).
   - `t.OK(expr, msg)` (aliases `t.TRUE`, `t.ASSERT`) — returns a code string for `eval()` that asserts an expression and dumps top-level variables on failure. Useful for compact arithmetic/state checks: `eval(t.OK('a + b === 3'))`. Do not use in CSP-restricted contexts.
10. **Testing HTTP code** — the package exports two subpath modules; in this repo import them via the relative path:
    - **Server harness** (`../src/server.js`) — `withServer(serverHandler, clientHandler, opts?)` per-test scoped, `setupServer(serverHandler, opts?)` for suite-shared via `beforeAll`/`afterAll` (returns live-getter handle — don't destructure at module load), `startServer(server, opts?)` procedural primitive, `record(handler?)` recording wrapper. Default host `'127.0.0.1'`. Cross-runtime via `node:http`.
    - **Response helpers** (`../src/response.js`) — `asText`/`asJson`/`asBytes`/`header`/`headers` working on both W3C `Response` and Node `http.IncomingMessage`.
    - For mock-server scenarios that record requests: wrap the handler in `record(handler?)` — it buffers each request as `{method, url, headers, body}` (body eagerly read as UTF-8) onto its `requests` array, then answers 204 or delegates. A delegate reads `entry.body` (its third argument), never the already-drained `req` stream. Assert with `t.match` + `t.any`; reset between tests with `rec.requests.length = 0` in your own `beforeEach` — `setupServer` owns the lifecycle; the caller owns state.
    - Reference tests: `tests/cli/test-server.js`, `tests/cli/test-record.js`, `tests/cli/test-response.js` (under `tests/cli/` because they import `node:http` and so can't run in the browser worker; the `tape6.cli` patterns in `package.json` pick them up).
11. **Browser-specific tests** — see "Browser testing" in `TESTING.md`.
    - Browsers run `.js`/`.mjs` only (no TS, no CJS), or `.html` shims with importmap.
    - A JS test file runs in a `srcdoc` frame (`testPageSrcdoc` in `src/driver/bootstrap.js`) whose address is `about:srcdoc`, so code under test that calls `history.replaceState` or `history.pushState` throws there. Test such a page from an `.html` test file, which loads by its real URL.
    - Place browser-only files in `tests/browser/` and add patterns to `"browser"` in the `tape6` config.
    - Run: `npx tape6-server --trace`, then open `http://localhost:3000`. Use `?q=<glob>` to filter, `?flags=FO` and `?par=N` to control output and parallelism.
12. **Environment-specific tests** — the `tape6` config in `package.json` supports per-env patterns (`tests`, `cli`, `node`, `bun`, `deno`, `browser`); all additive.
13. **Verify (CLI):** `node tests/test-<name>.js`, then `npm test` for regressions. Use `npm run test:seq` to debug. Add `--flags fo` to see which files run. Use `npx tape6 --info` to inspect resolved config without running tests. A file has 30 s to start its first test: for one that needs longer to load, set `TAPE6_WORKER_START_TIMEOUT=60000`. A slow `beforeAll` doesn't count. Judge each run by its exit status (`npm test; echo "exit=$?"`), never by the counts in the summary: `.claude/skills/run-tests/SKILL.md` § Reading the result lists what each reporter prints.
14. **Verify (browser):** `npx tape6-server --trace`, then `http://localhost:3000/?q=/tests/test-<name>.js`.
15. Report results and any failures.
