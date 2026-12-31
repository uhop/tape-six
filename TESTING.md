# Testing with tape-six

> This guide is for AI agents and developers working on projects that use `tape-six` for testing. It
> covers how to write tests, run them, and configure test discovery.

`tape-six` supports ES modules and CommonJS. TypeScript is supported natively — no transpilation
needed (Node 22+, Deno, Bun all run `.ts` files directly).

## Install

```bash
npm i -D tape-six
```

## Quick start

Create a test file (e.g., `tests/test-example.js`):

```js
import test from 'tape-six';

test('arithmetic', t => {
  t.equal(2 + 2, 4, 'addition');
  t.ok(10 > 5, 'comparison');
  t.deepEqual({a: 1}, {a: 1}, 'deep equality');
});
```

Run it directly:

```bash
node tests/test-example.js
```

Run all configured tests:

```bash
npx tape6 --flags FO
```

## Writing tests

### Importing

ES modules (`.js`, `.mjs`, `.ts`, `.mts`):

```js
import test from 'tape-six';
// or named imports:
import {test, describe, it, beforeAll, afterAll, beforeEach, afterEach} from 'tape-six';
```

CommonJS (`.cjs`, `.cts`):

```js
const {test} = require('tape-six');
```

### Registering tests

`test(name, options, testFn)` — all arguments are optional, recognized by type.

```js
test('name', t => {
  t.pass('unconditional pass');
});

test('async test', async t => {
  const result = await fetchData();
  t.equal(result.status, 200, 'status OK');
});
```

Aliases: `suite()`, `describe()`, `it()` — all identical to `test()`.

When called inside a test body, top-level functions (`test`, `it`, `describe`, and all hooks)
automatically delegate to the current tester. Using `t.test()`, `t.before()`, etc. is still
preferred because it makes the delegation explicit. The top-level form is convenient when porting
tests from frameworks like Mocha or Jest:

```js
import {describe, it, before, beforeEach} from 'tape-six';

describe('module', () => {
  before(() => {
    /* setup — same as t.before() */
  });
  beforeEach(() => {
    /* per-test setup */
  });

  it('works', t => {
    t.ok(true);
  });

  it('also works', t => {
    t.equal(1 + 1, 2);
  });
});
```

### Skip and TODO

```js
test.skip('not ready', t => {
  t.fail();
}); // skipped entirely
test.todo('in progress', t => {
  t.equal(1, 2);
}); // runs, failures not counted
```

### Assertions

All `msg` arguments are optional. If omitted, a generic message is used.

| Method                               | Checks                            | Common aliases                   |
| ------------------------------------ | --------------------------------- | -------------------------------- |
| `t.pass(msg)`                        | Unconditional pass                |                                  |
| `t.fail(msg)`                        | Unconditional fail                |                                  |
| `t.ok(val, msg)`                     | `val` is truthy                   | `true`, `assert`                 |
| `t.notOk(val, msg)`                  | `val` is falsy                    | `false`, `notok`                 |
| `t.error(err, msg)`                  | `err` is falsy                    | `ifError`, `ifErr`               |
| `t.equal(a, b, msg)`                 | `a === b`, but `NaN` equals `NaN` | `is`, `strictEqual`, `isEqual`   |
| `t.notEqual(a, b, msg)`              | `a !== b`, but `NaN` equals `NaN` | `not`, `notStrictEqual`, `isNot` |
| `t.deepEqual(a, b, msg)`             | Deep strict equality              | `same`, `isEquivalent`           |
| `t.notDeepEqual(a, b, msg)`          | Not deeply equal                  | `notSame`, `notEquivalent`       |
| `t.looseEqual(a, b, msg)`            | `a == b`                          |                                  |
| `t.notLooseEqual(a, b, msg)`         | `a != b`                          |                                  |
| `t.deepLooseEqual(a, b, msg)`        | Deep loose equality               |                                  |
| `t.notDeepLooseEqual(a, b, msg)`     | Not deeply loosely equal          |                                  |
| `t.throws(fn, m?, msg)`              | `fn()` throws (matches `m?`)      |                                  |
| `t.doesNotThrow(fn, msg)`            | `fn()` does not throw             |                                  |
| `t.matchString(str, re, msg)`        | `str` matches `re`                |                                  |
| `t.doesNotMatchString(str, re, msg)` | `str` doesn't match `re`          |                                  |
| `t.match(a, b, msg)`                 | Structural pattern match          |                                  |
| `t.doesNotMatch(a, b, msg)`          | No structural match               |                                  |
| `t.rejects(promise, m?, msg)`        | Rejects (matches `m?`) — `await`  | `doesNotResolve`                 |
| `t.resolves(promise, m?, msg)`       | Resolves (matches `m?`) — `await` | `doesNotReject`                  |

### Matchers for thrown and resolved values

`t.throws`, `t.rejects`, and `t.resolves` accept an optional **matcher** as their second argument.
If the second argument is a string, it's still treated as the message (backward compatible).

JavaScript lets code throw any value and reject a promise with any value, not only an `Error`. The
matcher sees the thrown value, the rejection reason, or the resolved value as is.

```js
t.throws(() => parse(''), TypeError); // Error subclass — instanceof
t.throws(() => parse(''), /unexpected end/); // RegExp on error.message
t.throws(
  () => parse(''),
  e => e.code === 'EPARSE'
); // predicate
t.throws(() => check(input), {code: 'EINVALID'}); // deep6 object pattern on a thrown plain object
await t.rejects(fetchData(), TypeError, 'wrong type');
await t.resolves(readConfig(), {strict: true}); // deep6 object pattern on the resolved value
```

Matcher rules:

- **Error subclass** (a function whose prototype is Error) → `instanceof` check.
- **RegExp**, or an object with its `test` method and a string `source`, such as an `RE2` instance →
  tested against `value.message` when the value is an `Error`, otherwise against `String(value)`.
- **Function** (non-Error-class) → predicate; truthy return = match.
- **Object** (non-null, non-RegExp) → uses deep6's `match()` for partial structural matching: every
  key the pattern names must be present in the value, and keys the pattern doesn't name are ignored.
  A plain-object pattern doesn't match a class instance, such as an `Error`: check an instance with
  its class, a RegExp, or a predicate, and inside a pattern with deep6's `matchInstanceOf`.
- **`null` or any primitive** → strict equality.

Falsy reasons (`null`, `0`, `false`, `''`, `NaN`) are correctly handled: `Promise.reject(null)` is
still a rejection, and `throw 0` is still a throw.

`t.throws` returns the thrown value, and `t.rejects` and `t.resolves` resolve to the rejection
reason and the resolved value, so further checks can follow, each reported on its own:

```js
const e = await t.rejects(fetchData());
t.equal(e?.code, 'ENOENT');
t.equal(e?.status, 404);
```

When nothing was thrown, or the promise settled the other way, the assertion fails and the value is
`undefined`; the `?.` keeps the checks that follow from throwing.

### Async assertions

`rejects` and `resolves` are async — always `await` them:

```js
test('async asserts', async t => {
  await t.rejects(Promise.reject(new Error('fail')), 'should reject');
  await t.resolves(Promise.resolve(42), 'should resolve');
});
```

### Wildcards in deep equality

Use `t.any` (or its alias `t._`) inside an expected value to accept any value at that position.
Useful for non-deterministic fields like timestamps or generated IDs:

```js
test('partial match', t => {
  const result = {id: 123, name: 'Alice', createdAt: new Date()};
  t.deepEqual(result, {id: t.any, name: 'Alice', createdAt: t.any});
});
```

### Async cancellation with `t.signal`

`t.signal` is an `AbortSignal` that fires when the test ends, times out, or is stopped. Pass it to
long-running async work so it cancels cleanly. The `AbortError` that this work then rejects with is
not reported as a failure of its own:

```js
test('aborts on test end', async t => {
  const res = await fetch(url, {signal: t.signal});
  t.equal(res.status, 200);
});
```

### Test options

`test(name, options, fn)` accepts an options object. Type-recognition makes the form flexible (any
of `test(opts, fn)`, `test(name, fn)`, `test(name, opts, fn)` is valid).

| Option                 | Effect                                                                                         |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| `name`                 | Test name (overrides positional)                                                               |
| `timeout`              | Milliseconds; if exceeded, the test fails, `t.signal` aborts, and the run stops waiting for it |
| `skip`                 | Skip the test (does not run)                                                                   |
| `todo`                 | Run, but failures don't count                                                                  |
| `beforeAll` / `before` | Run once before the test's first embedded test                                                 |
| `afterAll` / `after`   | Run once after the test's last embedded test                                                   |
| `beforeEach`           | Run before each embedded test                                                                  |
| `afterEach`            | Run after each embedded test                                                                   |

```js
test('with timeout', {timeout: 5000}, async t => {
  await longOperation();
});
```

By default tests have **no timeout**. Set `timeout` per test, or wrap a fixture suite to apply it
broadly.

A test the run stopped waiting for keeps running. An assert it makes after its end is reported under
the test running then, its message prefixed with `LATE (from "<test name>"): `. The same holds for
an assert any test makes from a callback that fires after its end. An embedded test such a body
starts is not run and fails with `Embedded test not run, its parent stopped: <name>`.

### Other tester methods

- `t.comment(msg)` — emit a TAP comment line.
- `t.skipTest(...args, msg)` — stands in for one assertion: reports it as skipped and does nothing
  else. To skip an assertion for now, rename it: `t.skipTest(a, b, 'msg')` in place of
  `t.equal(a, b, 'msg')`. The rest of the test still runs, and functions passed to `skipTest` are
  not called. To skip a whole test, use `test.skip()` or the `skip` option.
- `t.bailOut(msg)` — stop the entire run. Catastrophic; use sparingly. The run is reported as failed
  (`# not ok`, exit 1) even though no assertion failed — the counts stay truthful, the verdict does
  not read green.
- `t.plan(n)` — record the expected number of direct assertions. If the count diverges at test end,
  a `# plan != count: expected N, ran M` TAP comment is emitted (diagnostic only, doesn't fail the
  test). Subtest assertions don't count toward the parent's plan.
- `t.OK(expr, msg)` (aliases `t.TRUE`, `t.ASSERT`) — returns a code string for `eval()` that asserts
  an expression and dumps the values of the top-level identifiers in the expression on failure.
  Useful for compact arithmetic/state checks. Not usable in CSP-restricted contexts (uses `eval`).

  ```js
  test('OK evaluator', t => {
    const a = 1,
      b = 2,
      c = 'three';
    eval(t.OK('a + b + c === "3three"'));
    // on failure, the report includes: {a: 1, b: 2, c: "three"}
  });
  ```

### Nested (embedded) tests

Tests can be nested. The preferred way is `t.test()` because it makes the delegation explicit.
Top-level `test()`/`it()` are equivalent inside a test body — they auto-delegate to the current
tester:

```js
import {test, it} from 'tape-six';

test('suite', async t => {
  // these two forms are equivalent:
  await t.test('using t.test', t => {
    t.pass();
  });

  await it('using top-level it()', t => {
    t.ok(true);
  });
});
```

Embedded tests must be `await`ed to preserve execution order.

### Hooks (setup/teardown)

Hooks are scoped — they only affect tests at their registration level.

`before` is an alias for `beforeAll`, `after` is an alias for `afterAll`. These aliases work
everywhere: as named exports, on `test.before`/`test.after`, on `t.before`/`t.after`, and in options
objects.

**Top-level hooks** (affect all top-level tests in the file):

```js
import {test, beforeAll, afterAll, beforeEach, afterEach} from 'tape-six';
// or with aliases:
import {test, before, after, beforeEach, afterEach} from 'tape-six';

beforeAll(() => {
  /* once before first test */
});
afterAll(() => {
  /* once after last test */
});
beforeEach(() => {
  /* before each test */
});
afterEach(() => {
  /* after each test */
});
```

**Nested hooks** (affect embedded tests within a suite):

The preferred way is `t.before()`/`t.after()` because it makes the scope explicit. Top-level
`before()`/`after()` are equivalent inside a test body — they auto-delegate to the current tester:

```js
import {test, before, after, beforeEach} from 'tape-six';

test('database tests', async t => {
  let db;
  // these use top-level functions — they auto-delegate to t:
  before(async () => {
    db = await connect();
  });
  after(async () => {
    await db.close();
  });
  beforeEach(() => {
    /* reset state */
  });

  // equivalent using t. methods:
  // t.before(async () => { db = await connect(); });
  // t.after(async () => { await db.close(); });
  // t.beforeEach(() => { /* reset state */ });

  await t.test('insert', async t => {
    const result = await db.insert({name: 'Alice'});
    t.ok(result.id, 'got an id');
  });

  await t.test('query', async t => {
    const rows = await db.query('SELECT * FROM users');
    t.ok(rows.length > 0, 'has rows');
  });
});
```

**Hooks via options** (reusable across tests):

```js
const dbOpts = {
  beforeEach: () => resetFixtures(),
  afterEach: () => cleanupDb()
};

test('suite A', dbOpts, async t => {
  /* ... */
});
test('suite B', dbOpts, async t => {
  /* ... */
});
```

### When a hook throws

An error in a hook is reported as a failure that names the hook, and the rest of the run goes on:

- `beforeAll` — no test of its scope runs. The report lists each one as `NOT RUN`, and the
  `afterAll` hooks still run.
- `beforeEach` — its test fails without running. The next test runs.
- `afterEach` — the failure follows its test and names it. The next test runs.
- `afterAll` — the test that holds the hook fails, or the file does.

`afterEach` and `afterAll` hooks run from the last to the first, and one that throws doesn't keep
the others from running.

## Migrating from other test frameworks

`tape-six` supports `describe`/`it` and `before`/`after` aliases. When called inside a test body,
all top-level functions automatically delegate to the current tester. This means migration from
Mocha, Jest, or `node:test` is nearly mechanical — change the import and swap assertions.

### Mocha / Jest → tape-six

```js
// Mocha / Jest
describe('module', () => {
  before(() => {
    /* setup */
  });
  after(() => {
    /* teardown */
  });
  beforeEach(() => {
    /* per-test setup */
  });

  it('works', () => {
    expect(1).toBe(1);
  });
});
```

```js
// tape-six — just change the import and swap assertions
import {describe, it, before, after, beforeEach} from 'tape-six';

describe('module', () => {
  before(() => {
    /* setup */
  });
  after(() => {
    /* teardown */
  });
  beforeEach(() => {
    /* per-test setup */
  });

  it('works', t => {
    t.equal(1, 1);
  });
});
```

Key differences from Mocha/Jest:

- **Assertions** use `t.equal`, `t.deepEqual`, etc. instead of `expect`.
- The test function receives a `t` argument for assertions.
- No magic globals — everything is imported explicitly.
- `it()` inside `describe()` is auto-delegated, no need to use `t.test()`.
- `before()`/`after()` inside `describe()` are auto-delegated, no need to use
  `t.before()`/`t.after()`.

### Chai → tape-six

Chai is commonly used with Mocha and other test frameworks. Its `expect`/`should`/`assert` styles
all throw `AssertionError`, which `tape-six` catches automatically. You can use Chai assertions
directly inside `tape-six` tests, or replace them with `t.*` equivalents:

```js
// Chai expect style
import {expect} from 'chai';

describe('module', () => {
  it('works', () => {
    expect(1 + 1).to.equal(2);
    expect([1, 2]).to.deep.equal([1, 2]);
    expect(true).to.be.ok;
    expect(() => badFn()).to.throw();
  });
});
```

```js
// tape-six — Chai assertions work as-is, or replace with t.*
import {describe, it} from 'tape-six';

describe('module', () => {
  it('works', t => {
    t.equal(1 + 1, 2);
    t.deepEqual([1, 2], [1, 2]);
    t.ok(true);
    t.throws(() => badFn());
  });
});
```

You can also keep Chai alongside `tape-six` — failures are reported correctly either way:

```js
import {describe, it} from 'tape-six';
import {expect} from 'chai';

describe('mixed assertions', () => {
  it('uses both', t => {
    expect(1).to.be.lessThan(2); // Chai — caught automatically
    t.equal(1 + 1, 2); // tape-six native
  });
});
```

### node:test → tape-six

```js
// node:test
import {describe, it, before, after} from 'node:test';
import assert from 'node:assert/strict';

describe('module', () => {
  before(() => {
    /* setup */
  });
  it('works', () => {
    assert.equal(1, 1);
  });
});
```

```js
// tape-six — change import, optionally swap assert for t.*
import {describe, it, before} from 'tape-six';

describe('module', () => {
  before(() => {
    /* setup */
  });
  it('works', t => {
    t.equal(1, 1);
  });
});
```

Note: you can also keep using `node:assert` inside tape-six tests — `AssertionError` is caught
automatically (see [3rd-party assertion libraries](#3rd-party-assertion-libraries)).

### Quick reference

| Mocha / Jest / node:test            | tape-six equivalent                               |
| ----------------------------------- | ------------------------------------------------- |
| `describe(name, fn)`                | `describe(name, fn)` — same                       |
| `it(name, fn)`                      | `it(name, t => { ... })` — same, but receives `t` |
| `before(fn)`                        | `before(fn)` — same (alias for `beforeAll`)       |
| `after(fn)`                         | `after(fn)` — same (alias for `afterAll`)         |
| `beforeEach(fn)`                    | `beforeEach(fn)` — same                           |
| `afterEach(fn)`                     | `afterEach(fn)` — same                            |
| `expect(a).toBe(b)`                 | `t.equal(a, b)`                                   |
| `expect(a).toEqual(b)`              | `t.deepEqual(a, b)`                               |
| `expect(a).toBeTruthy()`            | `t.ok(a)`                                         |
| `expect(fn).toThrow()`              | `t.throws(fn)`                                    |
| `assert.equal(a, b)`                | `t.equal(a, b)` or keep `assert.equal`            |
| `assert.deepEqual(a, b)`            | `t.deepEqual(a, b)` or keep `assert.deepEqual`    |
| `expect(a).to.equal(b)` (Chai)      | `t.equal(a, b)` or keep `expect`                  |
| `expect(a).to.deep.equal(b)` (Chai) | `t.deepEqual(a, b)` or keep `expect`              |
| `expect(a).to.be.ok` (Chai)         | `t.ok(a)` or keep `expect`                        |
| `expect(fn).to.throw()` (Chai)      | `t.throws(fn)` or keep `expect`                   |

### 3rd-party assertion libraries

`tape-six` catches `AssertionError` automatically. You can use `chai` or `node:assert`:

```js
import test from 'tape-six';
import {expect} from 'chai';

test('with chai', t => {
  expect(1).to.be.lessThan(2);
  expect([1, 2]).to.deep.equal([1, 2]);
});
```

```js
import test from 'tape-six';
import assert from 'node:assert/strict';

test('with node:assert', t => {
  assert.equal(1 + 1, 2);
  assert.deepEqual({a: 1}, {a: 1});
});
```

## Running tests

### Single file

```bash
node tests/test-example.js            # Node.js
bun run tests/test-example.js         # Bun
deno run -A tests/test-example.js     # Deno
```

### All configured tests

```bash
npx tape6 --flags FO                  # parallel (worker threads)
npx tape6-seq --flags FO              # sequential (in-process, no workers)
npx tape6-proc --flags FO             # parallel (a subprocess per test file)
npx tape6 --par 4 --flags FO          # limit to 4 workers
npx tape6 --info --flags FO           # show config and exit without running tests
npx tape6 --flags=FO                  # = form is also supported
```

Options that take a value accept both space-separated (`--flags FO`) and `=`-separated
(`--flags=FO`) forms. The `=` form does not support quoting (e.g. `--flags="FO"` won't work); use
the space form when values need quoting.

**`tape6` vs `tape6-seq`**: The default `tape6` runner spawns worker threads to run test files in
parallel — faster, but each file runs in its own isolated context. `tape6-seq` runs all test files
sequentially in a single process — slower, but useful for debugging, for tests that share state, or
when worker threads are unavailable. `tape6-proc` runs each test file in its own subprocess — for
tests that modify process-wide globals or load single-threaded binary extensions. Under Bun and
Deno, run it as `` bun run `tape6-proc --self` `` or ``deno run -A `tape6-proc --self` -r -A`` (`-r`
passes an argument to each child; Deno children don't inherit the parent's permissions). It replaces
the separate `tape-six-proc` package; remove that dependency when you update `tape-six`.

### Selected test files

```bash
npx tape6 --flags FO tests/test-foo.js tests/test-bar.js
npx tape6-seq --flags FO tests/test-foo.js tests/test-bar.js
```

### One test of a file

Name a part of the test's name, with no edit to the file:

```bash
TAPE6_FILTER='last line' node tests/test-foo.js
npx tape6 --filter 'last line' tests/test-foo.js
npx tape6 --filter 'last line'                    # in all configured files
```

- The filter picks top-level tests whose names contain the text, with case respected. A matching
  test runs with its embedded tests; an embedded test can't be picked by itself.
- The report ends with a line such as `filter "last line": 1 of 7 tests matched`, so a partial run
  can't pass for a full one. Run the whole suite before you call the work done.
- When no name matches in any file, the run fails with `No test matches "last line"`.
- A file with no match runs none of its hooks. A matching `test.skip()` counts as a match.
- `--filter` wins over `TAPE6_FILTER`. The web app and the browser drivers use neither.
- A test that starts `tape-six` in another process passes the variable on, unless it clears it.

### Typical package.json scripts

```json
{
  "scripts": {
    "test": "tape6 --flags FO",
    "test:bun": "tape6-bun --flags FO",
    "test:deno": "tape6-deno --flags FO",
    "test:seq": "tape6-seq --flags FO",
    "test:seq:bun": "bun run `tape6-seq --self` --flags FO",
    "test:seq:deno": "deno run -A `tape6-seq --self` --flags FO"
  }
}
```

### Flags

Flags control test output. Uppercase = enabled, lowercase = disabled.

| Flag | Meaning                                |
| ---- | -------------------------------------- |
| `F`  | **F**ailures only — hide passing tests |
| `O`  | Fail **o**nce — stop at first failure  |
| `T`  | Show **t**ime for each test            |
| `D`  | Show **d**ata of failed tests          |
| `B`  | Show **b**anner with summary           |
| `N`  | Show assert **n**umber                 |
| `M`  | **M**onochrome — no colors             |
| `C`  | Don't **c**apture console output       |
| `H`  | **H**ide streams and console output    |

Common combinations: `FO` (failures only + stop at first), `FOT` (+ show time).

When multiple `--flags` are given, the last one wins. To see which files are being run (overriding
`--flags FO` from a script), append `--flags fo` — lowercase disables the flags.

### Other CLI options

| Option                | Effect                                                                |
| --------------------- | --------------------------------------------------------------------- |
| `--par N`             | Limit `tape6` to `N` parallel workers (default: number of CPU cores). |
| `--filter TEXT`       | Run only the tests whose names contain `TEXT`.                        |
| `--report-to ADDRESS` | Send each file's result to a `tape6-server`, such as `devbox:3000`.   |
| `--info`              | Print the resolved test config (file lists, env, importmap) and exit. |
| `--self`              | Print the path to the runner's own entry script (used in scripts).    |
| `--help`, `-h`        | Show usage.                                                           |
| `--version`, `-v`     | Show version.                                                         |

Options that take a value accept both space-separated (`--par 4`) and `=`-separated (`--par=4`)
forms.

### Environment variables

- `TAPE6_FLAGS` — flags string (alternative to `--flags`).
- `TAPE6_PAR` — number of parallel workers.
- `TAPE6_FILTER` — run only the tests whose names contain this text (alternative to `--filter`). It
  works for a file run directly too. See [One test of a file](#one-test-of-a-file).
- `TAPE6_TAP` — force TAP output format.
- `TAPE6_JSONL` — force JSONL output format: one JSON event per line. Each test's `end` event
  carries `fail`, `skip`, `todo`, and `diffTime`, the test's duration in milliseconds, so this is
  the machine-readable source for per-test outcome and timing. On the command line it is the only
  way to select the JSONL reporter; the `J` flag applies to the web application only.
- `TAPE6_MIN` — force minimal output format.
- `TAPE6_WORKER_START_TIMEOUT` — milliseconds a file has to start its first test. Default: `30000`.
  A file that doesn't fails with `No tests started in <n>ms`, and the other files still run. A file
  that has loaded without registering a test fails sooner, with `No tests found`. Raise this (e.g.,
  `60000`) for a file that needs longer to load. A slow `beforeAll` doesn't count against it, since
  the file has started by then.
- `TAPE6_WORKER_TIMEOUT` — milliseconds a file has to finish, counted from its first report.
  Default: `0` (disabled). A file that doesn't is stopped and fails with `Terminated after <n>ms`.

### Reading the result

The exit status is the verdict. Read it first, and read the output only to find what failed.

- `0` — every test passed.
- `1` — the run failed: a failed assertion outside a `todo` test, a bail-out (`t.bailOut()`), a test
  file that throws while loading, declares no tests, or starts none within
  `TAPE6_WORKER_START_TIMEOUT`, a worker stopped by `TAPE6_WORKER_TIMEOUT`, a list that names a
  missing file or group, or "No files found." when the patterns match nothing. Those messages name
  each wrong entry, or list the patterns and where they came from, and mark a pattern that arrived
  with its quotes.

A test file run directly (`node tests/test-foo.js`) exits the same way. A file that throws while
loading then prints only Node's error.

A pipe hides the status: `npm test | tail -20` reports the status of `tail`, which is `0`. Run the
command on its own and print its status:

```bash
npm test; echo "exit=$?"
```

To shorten long output, set `pipefail` in the same command, so that the pipe reports the status of
`npm test`:

```bash
set -o pipefail; npm test 2>&1 | tail -40; echo "exit=$?"
```

Each reporter also marks the end of the run. Judge by that marker, never by the counts: a bail-out
stops the run without a failed assertion, so the TTY summary reads `failed: 0` next to `⛔`.

| Reporter      | Selected by          | Passed                                                           | Failed                                                                                 |
| ------------- | -------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| TTY (default) | no reporter variable | the summary line starts with `♥️`                                | the summary line starts with `⛔`; failing tests and assertions are marked `✗`         |
| TAP           | `TAPE6_TAP=1`        | `# ok` near the end                                              | `# not ok` near the end; failing assertions read `not ok N`, a bail-out `# bailed out` |
| MIN           | `TAPE6_MIN=1`        | the last line is `Test: 0 Type: end Name: undefined Fail: false` | the same line ends with `Fail: true`                                                   |
| JSONL         | `TAPE6_JSONL=1`      | the last event is `{"type":"end","test":0,"fail":false,…}`       | the same event carries `"fail":true`; `"stopTest":true` marks a run stopped early      |

With the `F` flag (failures only), a green run prints only the summary line, so short output is
normal. Under the runner, a file that throws while loading appears as a failed assertion,
`✗ Error: …`. For a script that checks the result, set `TAPE6_JSONL=1`: every test's `end` event
carries `fail`, and the event's `name` says which test it was.

## Configuring test discovery

Add to `package.json`:

```json
{
  "tape6": {
    "tests": ["/tests/test-*.*js"],
    "importmap": {
      "imports": {
        "tape-six": "/node_modules/tape-six/index.js",
        "tape-six/": "/node_modules/tape-six/src/",
        "my-package": "/src/index.js",
        "my-package/": "/src/"
      }
    }
  }
}
```

- `tests` — glob patterns for test files (relative to project root with leading `/`). Common for all
  environments.
- `cli` — additional patterns for CLI-only environments (Node, Bun, Deno). Typically used for `.cjs`
  files that browsers cannot run. For CLI-only projects (no browser testing), it doesn't matter
  whether `.cjs` patterns go in `cli` or `tests` — all CLI runners handle both.
- `node`, `deno`, `bun`, `browser` — additional patterns specific to a given environment. These are
  **not overrides** — they are added to `tests` (and `cli` for non-browser).
- Any other name — a group of your own, such as `"dom": ["/tests/dom/*.js"]`. It runs only when a
  list names it: see [Choosing what to run](#choosing-what-to-run).
- `importmap` — import map for browser testing (standard
  [import map](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/script/type/importmap)
  format).

Example with environment-specific tests:

```json
{
  "tape6": {
    "tests": ["/tests/test-*.*js"],
    "cli": ["/tests/test-*.cjs"],
    "node": ["/tests/node/test-*.js"],
    "deno": ["/tests/deno/test-*.js"],
    "browser": ["/tests/browser/test-*.html"],
    "importmap": {
      "imports": {
        "tape-six": "/node_modules/tape-six/index.js",
        "tape-six/": "/node_modules/tape-six/src/"
      }
    }
  }
}
```

In this example, running `tape6` on Node will execute tests matching `/tests/node/test-*.js` +
`/tests/test-*.cjs` (cli) + `/tests/test-*.*js` (tests). Running in a browser will execute
`/tests/browser/test-*.html` + `/tests/test-*.*js` (tests) — `cli` patterns are skipped.

### Choosing what to run

Files given on the command line replace the configured ones:

```bash
npx tape6 tests/test-foo.js 'tests/dom/**/*.js'   # a file and a pattern
npx tape6 tests/dom                               # the configured test files in a folder
npx tape6 '@dom' tests/test-foo.js                # a group and a file
npx tape6 '!@dom'                                 # the configured files without a group
```

The same entries work in the web app's `?q=` and in the configured lists, except that the lists that
run by default, such as `tests`, can't hold a folder.

- Paths start at the project's root, with or without a leading `/`.
- Patterns can use `*`, `**`, `?`, `[ab]`, and `{a,b}`. They skip `node_modules` unless they name
  it.
- `@name` stands for one group of the `tape6` section, `tests`, `cli`, and `browser` included. A
  group can name other groups.
- `!` before any entry removes its files from what the list has so far. Inside a group it affects
  that group alone, but a run with no list joins its lists into one, so there a `!` in `tests` also
  removes files that `cli`, `node`, or `browser` added. On the command line, a list that starts with
  `!` starts from the configured files.
- Quote `'@name'`, `'!…'`, and patterns, since shells give those characters a meaning of their own.
- Write `./@name.js` for a file whose name starts with `@` or `!`.

A run fails before its first test when a named file, folder, or group doesn't exist, or when a group
contains itself. The message names every wrong entry.

## Browser testing

Browser tests use `tape6-server`, a pluggable test server bundled with `tape-six` that serves static
files and provides a web UI for running tests. Fixture plugins can be mounted under URL prefixes
(`--plugin`, the `tape6.server.plugins` config, or `PUT /--plugins` at runtime), the core is
embeddable in tests via `createTestServer()` from `tape-six/test-server.js`, and `--h2` switches to
HTTP/2 (Node-only). See the
[tape6-server wiki page](https://github.com/uhop/tape-six/wiki/Utility-%E2%80%90-tape6%E2%80%90server)
for the plugin contract.

### Setup

1. Configure `importmap` in `package.json` so the browser can resolve bare imports:

```json
{
  "tape6": {
    "tests": ["/tests/test-*.*js"],
    "browser": ["/tests/browser/test-*.html"],
    "importmap": {
      "imports": {
        "tape-six": "/node_modules/tape-six/index.js",
        "tape-six/": "/node_modules/tape-six/src/",
        "my-package": "/src/index.js",
        "my-package/": "/src/"
      }
    }
  }
}
```

2. Start the server:

```bash
npx tape6-server --trace
```

3. Open `http://localhost:3000` in a browser to see the web UI and run all configured tests.

### Running all configured browser tests

Navigate to:

```
http://localhost:3000/
```

The web app fetches the configured test list from the server and runs them. It lists the files by
folder: select files, folders, or groups, and click **Run**, or click **Run failed** to run only the
files that failed. To select first, open `http://localhost:3000/?view=files`, which runs nothing.
**Run on** switches between this browser and the runtime of the server, such as Node.js. **Results**
compares the latest result of each file in every browser and runtime that ran it.

### Running specific test files by name

Use the `?q=` query parameter (supports multiple values):

```
http://localhost:3000/?q=/tests/test-foo.js&q=/tests/test-bar.js
```

The server resolves them as on the command line, so patterns and groups work:

```
http://localhost:3000/?q=/tests/test-sample.*js
http://localhost:3000/?q=@dom
```

### Running a single test file (HTML shim)

Create an HTML file that loads test scripts directly with an inline import map:

```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>My tests</title>
    <script type="importmap">
      {
        "imports": {
          "tape-six": "/node_modules/tape-six/index.js",
          "tape-six/": "/node_modules/tape-six/src/"
        }
      }
    </script>
    <script type="module" src="../test-sample.js"></script>
  </head>
  <body>
    <h1>My tests</h1>
    <p>See the console.</p>
  </body>
</html>
```

Navigate to the HTML file directly (e.g., `http://localhost:3000/tests/browser/test-simple.html`).
Results appear in the browser console. This approach does not use the web UI.

### Flags and parallel execution in the browser

Append query parameters:

```
http://localhost:3000/?flags=FO&par=3
```

The page shows the expected and actual values of a failure unless `flags` has a lowercase `d`, and
its stack with `S`. It reports what a test prints to the console unless `flags` has `C` or `H`.

### Browser automation

For automated headless browser testing, use the dedicated packages:

- [tape-six-puppeteer](https://www.npmjs.com/package/tape-six-puppeteer) — runs configured browser
  tests with Puppeteer.
- [tape-six-playwright](https://www.npmjs.com/package/tape-six-playwright) — runs configured browser
  tests with Playwright.

Both integrate with `tape6-server` and the `__tape6_reportResults` callback to report pass/fail from
the command line.

### Browser limitations

- Browsers cannot run TypeScript files directly — only `.js` and `.mjs`.
- Browsers cannot run CommonJS (`.cjs`) files.
- Browsers can run HTML shim files in addition to JS files.
- A test page has a window of 1280 by 720 CSS pixels in the web UI and with the browser drivers,
  whatever the size of the browser. A page that you open by its own address has the browser's
  window.
- A JS test file runs in a `srcdoc` frame whose address is `about:srcdoc`, so code under test that
  calls `history.replaceState` or `history.pushState` throws a `SecurityError` there. Test such a
  page from an HTML test file, which loads by its real URL. If the page rewrites its address, copy
  the harness's `id`, `test-file-name`, and `flags` query parameters into `window.__tape6_id`,
  `window.__tape6_testFileName`, and `window.__tape6_flags` in a classic script before any module
  loads, so the reporter still finds them.

## Test file conventions

- **Naming**: `test-*.js`, `test-*.mjs`, `test-*.cjs`, `test-*.ts`, `test-*.mts`, `test-*.cts`.
- **Location**: typically `tests/` directory.
- **Self-contained**: each test file should be directly executable with `node`.
- **One concern per file**: group related tests in a single file, use embedded tests for
  sub-grouping.

## Patterns for AI agents writing tests

### Testing a new function

```js
import test from 'tape-six';
import {myFunction} from 'my-package/my-module.js';

test('myFunction', async t => {
  await t.test('returns correct result for basic input', t => {
    t.deepEqual(myFunction(1, 2), {sum: 3, product: 2});
  });

  await t.test('handles edge cases', t => {
    t.deepEqual(myFunction(0, 0), {sum: 0, product: 0});
    t.throws(() => myFunction(null), 'throws on null input');
  });

  await t.test('async variant', async t => {
    const result = await myFunction.async(1, 2);
    t.equal(result.sum, 3);
  });
});
```

### Testing a class

```js
import test from 'tape-six';
import {MyClass} from 'my-package/my-class.js';

test('MyClass', async t => {
  let instance;
  t.beforeEach(() => {
    instance = new MyClass();
  });

  await t.test('constructor', t => {
    t.ok(instance, 'creates instance');
    t.equal(instance.size, 0, 'starts empty');
  });

  await t.test('add', t => {
    instance.add('item');
    t.equal(instance.size, 1, 'size increases');
  });

  await t.test('remove', t => {
    instance.add('item');
    instance.remove('item');
    t.equal(instance.size, 0, 'size decreases');
  });
});
```

### Writing a CommonJS test

Always use `require()` — it is the correct and idiomatic CJS pattern:

```cjs
const {test} = require('tape-six');
const {myFunction} = require('my-package');

test('myFunction from CJS', t => {
  t.equal(myFunction(1, 2), 3);
});
```

> **IMPORTANT:** Do NOT use `await import()` as a substitute for `require()`. It is only needed when
> the module under test uses top-level `await` (which is rare). For local project modules, verify
> first — e.g., grep for `^await` at the top level of the source file. If it has no top-level
> `await`, use `require()`.

Rare fallback for modules with top-level `await`:

```cjs
const {test} = require('tape-six');

test('async module from CJS', async t => {
  const {myFunction} = await import('my-async-package');
  t.equal(myFunction(1, 2), 3);
});
```

### Verifying after writing tests

```bash
node tests/test-<name>.js    # run your new test file directly
npm test                      # run full suite to check for regressions
```

Judge each run by its exit status (`npm test; echo "exit=$?"`), never by the counts in the summary.
See [Reading the result](#reading-the-result).

## Related packages

- [tape-six-puppeteer](https://www.npmjs.com/package/tape-six-puppeteer) — automates browser testing
  with Puppeteer. Runs configured browser tests headlessly from the command line.
- [tape-six-playwright](https://www.npmjs.com/package/tape-six-playwright) — automates browser
  testing with Playwright. Same as above but using Playwright.
- [tape-six-fast-check](https://www.npmjs.com/package/tape-six-fast-check) — property-based testing
  with [fast-check](https://fast-check.dev/): `t.prop()` for properties and `t.scheduler()` for
  race-condition tests, each reported as one assertion. Without the plugin, call `fc.assert()`
  inside a plain test.

## Links

- Full API reference: https://github.com/uhop/tape-six/wiki/Tester
- Hooks documentation: https://github.com/uhop/tape-six/wiki/Before-and-after-hooks
- Configuration: https://github.com/uhop/tape-six/wiki/Set-up-tests
- Supported flags: https://github.com/uhop/tape-six/wiki/Supported-flags
- npm: https://www.npmjs.com/package/tape-six
