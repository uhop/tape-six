/**
 * Matcher accepted by `throws`, `rejects`, and `resolves`. It sees the thrown value, the
 * rejection reason, or the resolved value as is: any value, not only an `Error`.
 *
 * - An `Error` subclass — checks `instanceof`.
 * - A `RegExp`, or an object with its `test` method and a string `source`, such as an `RE2`
 *   instance — tested against `value.message` when the value is an `Error`, otherwise against
 *   `String(value)`.
 * - A predicate function — called with the value; truthy return = match.
 * - An object pattern — uses deep6's `match` for structural matching: every key it names must be
 *   present. A plain-object pattern doesn't match a class instance, such as an `Error`: check an
 *   instance with its class, a `RegExp`, or a predicate.
 * - `null` or any primitive — strict equality.
 */
export type AssertionMatcher =
  (new (...args: any[]) => Error) | RegExp | ((value: unknown) => boolean) | object | null;

/**
 * What `matchString` and `doesNotMatchString` test a string with: a `RegExp`, an `RE2` instance,
 * or any other object with a `test` method.
 */
export declare interface StringMatcher {
  test(string: string): boolean;
}

/**
 * Test options
 */
export declare interface TestOptions {
  /**
   * The name of the test
   */
  name?: string;

  /**
   * The test function
   */
  testFn?: (t: Tester) => void | Promise<void>;

  /**
   * Skips the test. The test will not be run.
   */
  skip?: boolean;

  /**
   * Marks the test as a TODO. The test can fail or pass and does not count towards the test suite's result.
   */
  todo?: boolean;

  /**
   * The timeout for the test in milliseconds. If the test takes longer than this, it fails, its `signal` is aborted, and the run stops waiting for it.
   * If not specified, no timeout is used for the test.
   */
  timeout?: number;

  /**
   * A function that will be called before all 1st-level embedded tests in the test/suite.
   */
  beforeAll?: () => void | Promise<void>;

  /**
   * A function that will be called after all 1st-level embedded tests in the test/suite.
   */
  afterAll?: () => void | Promise<void>;

  /**
   * A function that will be called before each 1st-level embedded test in the test/suite.
   */
  beforeEach?: () => void | Promise<void>;

  /**
   * A function that will be called after each 1st-level embedded test in the test/suite.
   */
  afterEach?: () => void | Promise<void>;

  /**
   * A function that will be called before all 1st-level embedded tests in the test/suite. An alias for `beforeAll`.
   */
  before?: () => void | Promise<void>;

  /**
   * A function that will be called after all 1st-level embedded tests in the test/suite. An alias for `afterAll`.
   */
  after?: () => void | Promise<void>;
}

/**
 * Test interface
 */
export declare interface Tester {
  /**
   * A symbol that can be used to match any value.
   */
  any: symbol;

  /**
   * A symbol that can be used to match any value. An alias of `any`.
   */
  _: symbol;

  /**
   * A signal that can be used to abort asynchronous operations. It is triggered when the test ends.
   */
  signal: AbortSignal;

  /**
   * Records the expected number of direct assertions. When the test ends, a
   * `# plan != count: expected N, ran M` TAP comment is emitted if the count
   * diverges. Diagnostic only — does not fail the test. Subtest assertions
   * don't count toward the parent's plan.
   * @param n - The expected number of assertions (non-negative integer)
   */
  plan(n: number): void;

  /**
   * Adds a comment to the test. It is shown in the output, but does not affect the test result.
   * @param msg - The comment message
   */
  comment(msg: string): void;

  /**
   * Stands in for one assertion: reports it as skipped and does nothing else. Rename an
   * assertion to `skipTest` to skip it for now; the rest of the test still runs, and functions
   * passed here are not called.
   * @param args - Optional arguments, ignored. The last string argument is the message.
   */
  skipTest(...args: any[]): void;

  /**
   * Stops the test suite. No more tests will be run.
   * @param msg - Optional message to display
   */
  bailOut(msg?: string): void;

  // lifted from `test()`

  /**
   * Creates a new embedded test with the given name and function.
   * @param name - The name of the test
   * @param fn - The test function
   * @param options - The test options
   */
  test(name: string, fn: (t: Tester) => void | Promise<void>, options?: TestOptions): Promise<void>;

  /**
   * Creates a new embedded test with the given name and function.
   * @param name - The name of the test
   * @param options - The test options
   * @param fn - The test function
   */
  test(
    name: string,
    options?: TestOptions,
    fn?: (t: Tester) => void | Promise<void>
  ): Promise<void>;

  /**
   * Creates a new embedded test with the given name and function.
   * @param fn - The test function
   * @param options - The test options
   * @param name - The name of the test
   */
  test(fn: (t: Tester) => void | Promise<void>, options: TestOptions, name?: string): Promise<void>;

  /**
   * Creates a new embedded test with the given name and function.
   * @param fn - The test function
   * @param name - The name of the test
   * @param options - The test options
   */
  test(fn: (t: Tester) => void | Promise<void>, name: string, options?: TestOptions): Promise<void>;

  /**
   * Creates a new embedded test with the given name and function.
   * @param options - The test options
   * @param fn - The test function
   * @param name - The name of the test
   */
  test(options: TestOptions, fn: (t: Tester) => void | Promise<void>, name?: string): Promise<void>;

  /**
   * Creates a new embedded test with the given name and function.
   * @param options - The test options
   * @param name - The name of the test
   * @param fn - The test function
   */
  test(
    options: TestOptions,
    name?: string,
    fn?: (t: Tester) => void | Promise<void>
  ): Promise<void>;

  /**
   * Skips the test. The test will not be run.
   * @param name - The name of the test
   * @param fn - The test function
   * @param options - The test options
   */
  skip(name: string, fn: (t: Tester) => void | Promise<void>, options?: TestOptions): Promise<void>;

  /**
   * Skips the test. The test will not be run.
   * @param name - The name of the test
   * @param options - The test options
   * @param fn - The test function
   */
  skip(
    name: string,
    options?: TestOptions,
    fn?: (t: Tester) => void | Promise<void>
  ): Promise<void>;

  /**
   * Skips the test. The test will not be run.
   * @param fn - The test function
   * @param options - The test options
   * @param name - The name of the test
   */
  skip(fn: (t: Tester) => void | Promise<void>, options: TestOptions, name: string): Promise<void>;

  /**
   * Skips the test. The test will not be run.
   * @param fn - The test function
   * @param name - The name of the test
   * @param options - The test options
   */
  skip(
    fn: (t: Tester) => void | Promise<void>,
    name?: string,
    options?: TestOptions
  ): Promise<void>;

  /**
   * Skips the test. The test will not be run.
   * @param options - The test options
   * @param fn - The test function
   * @param name - The name of the test
   */
  skip(options: TestOptions, fn: (t: Tester) => void | Promise<void>, name?: string): Promise<void>;

  /**
   * Skips the test. The test will not be run.
   * @param options - The test options
   * @param name - The name of the test
   * @param fn - The test function
   */
  skip(
    options: TestOptions,
    name?: string,
    fn?: (t: Tester) => void | Promise<void>
  ): Promise<void>;

  /**
   * Creates a new embedded test with the given name and function.
   * It is a TODO test, which can fail or pass and does not count towards the test suite's result.
   * @param name - The name of the test
   * @param fn - The test function
   * @param options - The test options
   */
  todo(name: string, fn: (t: Tester) => void | Promise<void>, options?: TestOptions): Promise<void>;

  /**
   * Creates a new embedded test with the given name and function.
   * It is a TODO test, which can fail or pass and does not count towards the test suite's result.
   * @param name - The name of the test
   * @param options - The test options
   * @param fn - The test function
   */
  todo(
    name: string,
    options?: TestOptions,
    fn?: (t: Tester) => void | Promise<void>
  ): Promise<void>;

  /**
   * Creates a new embedded test with the given name and function.
   * It is a TODO test, which can fail or pass and does not count towards the test suite's result.
   * @param fn - The test function
   * @param options - The test options
   * @param name - The name of the test
   */
  todo(fn: (t: Tester) => void | Promise<void>, options: TestOptions, name?: string): Promise<void>;

  /**
   * Creates a new embedded test with the given name and function.
   * It is a TODO test, which can fail or pass and does not count towards the test suite's result.
   * @param fn - The test function
   * @param name - The name of the test
   * @param options - The test options
   */
  todo(
    fn: (t: Tester) => void | Promise<void>,
    name?: string,
    options?: TestOptions
  ): Promise<void>;

  /**
   * Creates a new embedded test with the given name and function.
   * It is a TODO test, which can fail or pass and does not count towards the test suite's result.
   * @param options - The test options
   * @param fn - The test function
   * @param name - The name of the test
   */
  todo(options: TestOptions, fn: (t: Tester) => void | Promise<void>, name?: string): Promise<void>;

  /**
   * Creates a new embedded test with the given name and function.
   * It is a TODO test, which can fail or pass and does not count towards the test suite's result.
   * @param options - The test options
   * @param name - The name of the test
   * @param fn - The test function
   */
  todo(
    options: TestOptions,
    name?: string,
    fn?: (t: Tester) => void | Promise<void>
  ): Promise<void>;

  /**
   * Runs a callback-based test wrapped in a promise. `fn` is expected to be synchronous: it wires
   * `resolve` and `reject` into callback-based code, and asynchronous logic belongs in a plain test.
   * @param name - The name of the test
   * @param fn - The test function
   * @param options - The test options
   */
  asPromise(
    name: string,
    fn: (t: Tester, resolve: () => void, reject: (error: unknown) => void) => void,
    options?: TestOptions
  ): Promise<void>;

  /**
   * Runs a callback-based test wrapped in a promise. `fn` is expected to be synchronous: it wires
   * `resolve` and `reject` into callback-based code, and asynchronous logic belongs in a plain test.
   * @param name - The name of the test
   * @param options - The test options
   * @param fn - The test function
   */
  asPromise(
    name: string,
    options?: TestOptions,
    fn?: (t: Tester, resolve: () => void, reject: (error: unknown) => void) => void
  ): Promise<void>;

  /**
   * Runs a callback-based test wrapped in a promise. `fn` is expected to be synchronous: it wires
   * `resolve` and `reject` into callback-based code, and asynchronous logic belongs in a plain test.
   * @param fn - The test function
   * @param options - The test options
   * @param name - The name of the test
   */
  asPromise(
    fn: (t: Tester, resolve: () => void, reject: (error: unknown) => void) => void,
    options: TestOptions,
    name?: string
  ): Promise<void>;

  /**
   * Runs a callback-based test wrapped in a promise. `fn` is expected to be synchronous: it wires
   * `resolve` and `reject` into callback-based code, and asynchronous logic belongs in a plain test.
   * @param fn - The test function
   * @param name - The name of the test
   * @param options - The test options
   */
  asPromise(
    fn: (t: Tester, resolve: () => void, reject: (error: unknown) => void) => void,
    name?: string,
    options?: TestOptions
  ): Promise<void>;

  /**
   * Runs a callback-based test wrapped in a promise. `fn` is expected to be synchronous: it wires
   * `resolve` and `reject` into callback-based code, and asynchronous logic belongs in a plain test.
   * @param options - The test options
   * @param fn - The test function
   * @param name - The name of the test
   */
  asPromise(
    options: TestOptions,
    fn: (t: Tester, resolve: () => void, reject: (error: unknown) => void) => void,
    name?: string
  ): Promise<void>;

  /**
   * Runs a callback-based test wrapped in a promise. `fn` is expected to be synchronous: it wires
   * `resolve` and `reject` into callback-based code, and asynchronous logic belongs in a plain test.
   * @param options - The test options
   * @param name - The name of the test
   * @param fn - The test function
   */
  asPromise(
    options: TestOptions,
    name?: string,
    fn?: (t: Tester, resolve: () => void, reject: (error: unknown) => void) => void
  ): Promise<void>;

  // hooks

  /**
   * Registers a function that will be called before all 1st-level embedded tests in the current scope.
   * @param fn a hook function
   */
  beforeAll(fn: () => void | Promise<void>): void;

  /**
   * Registers a function that will be called after all 1st-level embedded tests in the current scope.
   * @param fn a hook function
   */
  afterAll(fn: () => void | Promise<void>): void;

  /**
   * Registers a function that will be called before each 1st-level embedded test in the current scope.
   * @param fn a hook function
   */
  beforeEach(fn: () => void | Promise<void>): void;

  /**
   * Registers a function that will be called after each 1st-level embedded test in the current scope.
   * @param fn a hook function
   */
  afterEach(fn: () => void | Promise<void>): void;

  /**
   * Registers a function that will be called before all 1st-level embedded tests in the current scope. An alias for `beforeAll`.
   * @param fn a hook function
   */
  before(fn: () => void | Promise<void>): void;

  /**
   * Registers a function that will be called after all 1st-level embedded tests in the current scope. An alias for `afterAll`.
   * @param fn a hook function
   */
  after(fn: () => void | Promise<void>): void;

  // asserts

  /**
   * Asserts that the test passed.
   * @param msg - Optional message to display if the assertion fails
   */
  pass(msg?: string): void;

  /**
   * Asserts that the test failed.
   * @param msg - Optional message to display if the assertion fails
   */
  fail(msg?: string): void;

  /**
   * Asserts that `value` is truthy.
   * @param value - The value to test
   * @param message - Optional message to display if the assertion fails
   */
  ok(value: unknown, message?: string): void;

  /**
   * Reports an assertion from an externally captured source `marker`, so the
   * reported location points at the caller rather than this method. Integration
   * primitive for the `tape-six-invariant` host adapter; not a user-facing
   * assertion. With no `operator`/`expected`/`actual` it behaves like `assert`.
   * @param assertion - the assertion descriptor (verdict, message, marker, info)
   */
  reportAssertion(assertion: TesterAssertion): void;

  /**
   * Asserts that `value` is not truthy.
   * @param value - The value to test
   * @param message - Optional message to display if the assertion fails
   */
  notOk(value: unknown, message?: string): void;

  /**
   * Asserts that `error` is falsy. If the value is truthy (e.g. an Error object), the assertion fails.
   * @param error - The value to test
   * @param message - Optional message to display if the assertion fails
   */
  error(error: Error | null | unknown, message?: string): void;

  /**
   * Asserts that `actual` is strictly equal to `expected`. Uses `===` comparison, except that `NaN` equals `NaN`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  strictEqual(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is not strictly equal to `expected`. Uses `!==` comparison, except that `NaN` equals `NaN`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  notStrictEqual(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is loosely equal to `expected`. Uses `==` comparison.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  looseEqual(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is not loosely equal to `expected`. Uses `!=` comparison.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  notLooseEqual(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is deeply equal to `expected`. Uses strict comparison.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  deepEqual(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is not deeply equal to `expected`. Uses strict comparison.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  notDeepEqual(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is deeply equal to `expected`. Uses loose comparison.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  deepLooseEqual(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is not deeply equal to `expected`. Uses loose comparison.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  notDeepLooseEqual(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `fn` throws. Any thrown value counts, not only an `Error`.
   * @param fn - The function to test
   * @param message - Optional message to display if the assertion fails
   * @returns The thrown value, for further checks; `undefined` when nothing was thrown
   */
  throws(fn: () => void, message?: string): unknown;
  /**
   * Asserts that `fn` throws a value matching `matcher`. Any thrown value counts, not only an `Error`.
   * `matcher` may be:
   * - an `Error` subclass (checks `instanceof`)
   * - a `RegExp` or an `RE2` instance (tested against `value.message` when the thrown value is an `Error`, otherwise against `String(value)`)
   * - a predicate function (called with the thrown value; truthy return = match)
   * - an object pattern (uses deep6's `match`; a plain-object pattern doesn't match a class
   *   instance, such as an `Error`)
   * - `null` or any primitive (strict equality)
   * @param fn - The function to test
   * @param matcher - The matcher to apply to the thrown value
   * @param message - Optional message to display if the assertion fails
   * @returns The thrown value, for further checks; `undefined` when nothing was thrown
   */
  throws(fn: () => void, matcher: AssertionMatcher, message?: string): unknown;

  /**
   * Asserts that `fn` does not throw an error.
   * @param fn - The function to test
   * @param message - Optional message to display if the assertion fails
   */
  doesNotThrow(fn: () => void, message?: string): void;

  /**
   * Asserts that `string` matches the regular expression `regexp`.
   * @param string - The string to test. Any other value throws: convert it with `String(value)`
   * @param regexp - The regular expression to test against, or any object with a `test` method
   * @param message - Optional message to display if the assertion fails
   */
  matchString(string: string | String, regexp: StringMatcher, message?: string): void;

  /**
   * Asserts that `string` does not match the regular expression `regexp`.
   * @param string - The string to test. Any other value throws: convert it with `String(value)`
   * @param regexp - The regular expression to test against, or any object with a `test` method
   * @param message - Optional message to display if the assertion fails
   */
  doesNotMatchString(string: string | String, regexp: StringMatcher, message?: string): void;

  /**
   * Asserts that `actual` matches `expected`. This is a structural object comparison: every key
   * `expected` names must be present, and a plain object doesn't match a class instance.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  match(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` does not match `expected`. This is a structural object comparison.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  doesNotMatch(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `promise` is rejected.
   * @param promise - The promise to test
   * @param message - Optional message to display if the assertion fails
   * @returns The rejection reason, for further checks; `undefined` when the promise resolved
   */
  rejects(promise: Promise<unknown>, message?: string): Promise<unknown>;
  /**
   * Asserts that `promise` is rejected with a reason matching `matcher`.
   * See `throws` for the `matcher` semantics.
   * @param promise - The promise to test
   * @param matcher - The matcher to apply to the rejection reason
   * @param message - Optional message to display if the assertion fails
   * @returns The rejection reason, for further checks; `undefined` when the promise resolved
   */
  rejects(promise: Promise<unknown>, matcher: AssertionMatcher, message?: string): Promise<unknown>;

  /**
   * Asserts that `promise` is resolved.
   * @param promise - The promise to test
   * @param message - Optional message to display if the assertion fails
   * @returns The resolved value, for further checks; `undefined` when the promise rejected
   */
  resolves<T>(promise: Promise<T>, message?: string): Promise<T | undefined>;
  /**
   * Asserts that `promise` is resolved with a value matching `matcher`.
   * See `throws` for the `matcher` semantics (applied to the resolved value).
   * @param promise - The promise to test
   * @param matcher - The matcher to apply to the resolved value
   * @param message - Optional message to display if the assertion fails
   * @returns The resolved value, for further checks; `undefined` when the promise rejected
   */
  resolves<T>(
    promise: Promise<T>,
    matcher: AssertionMatcher,
    message?: string
  ): Promise<T | undefined>;

  /**
   * Returns a code as a string for evaluation that checks if the condition is truthy.
   * @param condition - The JS condition to check as a string
   * @param message - Optional message to display if the assertion fails
   * @param options - Optional options object. `self` is the name of the tester argument, which should be used in the code. Default: `"t"`.
   */
  OK(condition: string, message?: string, options?: {self?: string}): string;
  /**
   * Returns a code as a string for evaluation that checks if the condition is truthy.
   * @param condition - The JS condition to check as a string
   * @param options - Optional options object. `self` is the name of the tester argument, which should be used in the code. Default: `"t"`.
   */
  OK(condition: string, options: {self?: string}): string;

  // aliases

  /**
   * Asserts that `value` is truthy. Alias of `ok`.
   * @param value - The value to test
   * @param message - Optional message to display if the assertion fails
   */
  true(value: unknown, message?: string): void;

  /**
   * Asserts that `value` is truthy. Alias of `ok`.
   * @param value - The value to test
   * @param message - Optional message to display if the assertion fails
   */
  assert(value: unknown, message?: string): void;

  /**
   * Asserts that `value` is falsy. Alias of `notOk`.
   * @param value - The value to test
   * @param message - Optional message to display if the assertion fails
   */
  false(value: unknown, message?: string): void;

  /**
   * Asserts that `value` is not truthy. Alias of `notOk`.
   * @param value - The value to test
   * @param message - Optional message to display if the assertion fails
   */
  notok(value: unknown, message?: string): void;

  /**
   * Asserts that `error` is falsy. If the value is truthy (e.g. an Error object), the assertion fails. Alias of `error`.
   * @param error - The value to test
   * @param message - Optional message to display if the assertion fails
   */
  ifError(error: Error | null | unknown, message?: string): void;

  /**
   * Asserts that `error` is falsy. If the value is truthy (e.g. an Error object), the assertion fails. Alias of `error`.
   * @param error - The value to test
   * @param message - Optional message to display if the assertion fails
   */
  ifErr(error: Error | null | unknown, message?: string): void;

  /**
   * Asserts that `error` is falsy. If the value is truthy (e.g. an Error object), the assertion fails. Alias of `error`.
   * @param error - The value to test
   * @param message - Optional message to display if the assertion fails
   */
  iferror(error: Error | null | unknown, message?: string): void;

  /**
   * Asserts that `a` is strictly equal to `b`. Alias of `strictEqual`.
   * @param a - The first value
   * @param b - The second value
   * @param message - Optional message to display if the assertion fails
   */
  is(a: unknown, b: unknown, message?: string): void;

  /**
   * Asserts that `actual` is strictly equal to `expected`. Alias of `strictEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  equal(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is strictly equal to `expected`. Alias of `strictEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  equals(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is strictly equal to `expected`. Alias of `strictEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  isEqual(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is strictly equal to `expected`. Alias of `strictEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  strictEquals(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is not equal to `expected`. Alias of `notStrictEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  not(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is not equal to `expected`. Alias of `notStrictEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  notEqual(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is not equal to `expected`. Alias of `notStrictEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  notEquals(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is not equal to `expected`. Alias of `notStrictEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  isNotEqual(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is not equal to `expected`. Alias of `notStrictEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  doesNotEqual(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is not equal to `expected`. Alias of `notStrictEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  isUnequal(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is not equal to `expected`. Alias of `notStrictEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  notStrictEquals(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is not equal to `expected`. Alias of `notStrictEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  isNot(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is loosely equal to `expected`. Alias of `looseEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  looseEquals(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is not loosely equal to `expected`. Alias of `notLooseEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  notLooseEquals(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is deeply equal to `expected`. Alias of `deepEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  same(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is deeply equal to `expected`. Alias of `deepEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  deepEquals(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is deeply equal to `expected`. Alias of `deepEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  isEquivalent(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is not deeply equal to `expected`. Alias of `notDeepEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  notSame(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is not deeply equal to `expected`. Alias of `notDeepEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  notDeepEquals(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is not deeply equal to `expected`. Alias of `notDeepEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  notEquivalent(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is not deeply equal to `expected`. Alias of `notDeepEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  notDeeply(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is not deeply equal to `expected`. Alias of `notDeepEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  isNotDeepEqual(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `actual` is not deeply equal to `expected`. Alias of `notDeepEqual`.
   * @param actual - The actual value
   * @param expected - The expected value
   * @param message - Optional message to display if the assertion fails
   */
  isNotEquivalent(actual: unknown, expected: unknown, message?: string): void;

  /**
   * Asserts that `promise` is rejected. Alias of `rejects`.
   * @param promise - The promise to test
   * @param message - Optional message to display if the assertion fails
   */
  doesNotResolve(promise: Promise<unknown>, message?: string): Promise<unknown>;
  /**
   * Asserts that `promise` is rejected with a reason matching `matcher`. Alias of `rejects`.
   * @param promise - The promise to test
   * @param matcher - The matcher to apply to the rejection reason
   * @param message - Optional message to display if the assertion fails
   */
  doesNotResolve(
    promise: Promise<unknown>,
    matcher: AssertionMatcher,
    message?: string
  ): Promise<unknown>;

  /**
   * Asserts that `promise` is resolved. Alias of `resolves`.
   * @param promise - The promise to test
   * @param message - Optional message to display if the assertion fails
   */
  doesNotReject<T>(promise: Promise<T>, message?: string): Promise<T | undefined>;
  /**
   * Asserts that `promise` is resolved with a value matching `matcher`. Alias of `resolves`.
   * @param promise - The promise to test
   * @param matcher - The matcher to apply to the resolved value
   * @param message - Optional message to display if the assertion fails
   */
  doesNotReject<T>(
    promise: Promise<T>,
    matcher: AssertionMatcher,
    message?: string
  ): Promise<T | undefined>;

  /**
   * Returns a code as a string for evaluation that checks if the condition is truthy.
   * @param condition - The JS condition to check as a string
   * @param message - Optional message to display if the assertion fails
   * @param options - Optional options object. `self` is the name of the tester argument, which should be used in the code. Default: `"t"`.
   */
  TRUE(condition: string, message?: string, options?: {self?: string}): string;
  /**
   * Returns a code as a string for evaluation that checks if the condition is truthy.
   * @param condition - The JS condition to check as a string
   * @param options - Optional options object. `self` is the name of the tester argument, which should be used in the code. Default: `"t"`.
   */
  TRUE(condition: string, options: {self?: string}): string;

  /**
   * Returns a code as a string for evaluation that checks if the condition is truthy.
   * @param condition - The JS condition to check as a string
   * @param message - Optional message to display if the assertion fails
   * @param options - Optional options object. `self` is the name of the tester argument, which should be used in the code. Default: `"t"`.
   */
  ASSERT(condition: string, message?: string, options?: {self?: string}): string;
  /**
   * Returns a code as a string for evaluation that checks if the condition is truthy.
   * @param condition - The JS condition to check as a string
   * @param options - Optional options object. `self` is the name of the tester argument, which should be used in the code. Default: `"t"`.
   */
  ASSERT(condition: string, options: {self?: string}): string;
}

export declare interface Test {
  /**
   * Creates a new test with the given name and function.
   * @param name - The name of the test
   * @param fn - The test function
   * @param options - The test options
   */
  (name: string, fn: (t: Tester) => void | Promise<void>, options?: TestOptions): Promise<void>;
  /**
   * Creates a new test with the given name and function.
   * @param name - The name of the test
   * @param fn - The test function
   * @param options - The test options
   */
  (name: string, options?: TestOptions, fn?: (t: Tester) => void | Promise<void>): Promise<void>;
  /**
   * Creates a new test with the given name and function.
   * @param fn - The test function
   * @param options - The test options
   * @param name - The name of the test
   */
  (fn: (t: Tester) => void | Promise<void>, options: TestOptions, name?: string): Promise<void>;
  /**
   * Creates a new test with the given name and function.
   * @param fn - The test function
   * @param name - The name of the test
   * @param options - The test options
   */
  (fn: (t: Tester) => void | Promise<void>, name?: string, options?: TestOptions): Promise<void>;
  /**
   * Creates a new test with the given name and function.
   * @param options - The test options
   * @param fn - The test function
   * @param name - The name of the test
   */
  (options: TestOptions, fn: (t: Tester) => void | Promise<void>, name?: string): Promise<void>;
  /**
   * Creates a new test with the given name and function.
   * @param options - The test options
   * @param name - The name of the test
   * @param fn - The test function
   */
  (options: TestOptions, name?: string, fn?: (t: Tester) => void | Promise<void>): Promise<void>;

  /**
   * Creates a new test that will be skipped.
   * @param name - The name of the test
   * @param fn - The test function
   * @param options - The test options
   */
  skip(name: string, fn: (t: Tester) => void | Promise<void>, options?: TestOptions): Promise<void>;
  /**
   * Creates a new test that will be skipped.
   * @param name - The name of the test
   * @param options - The test options
   * @param fn - The test function
   */
  skip(
    name: string,
    options?: TestOptions,
    fn?: (t: Tester) => void | Promise<void>
  ): Promise<void>;
  /**
   * Creates a new test that will be skipped.
   * @param fn - The test function
   * @param options - The test options
   * @param name - The name of the test
   */
  skip(fn: (t: Tester) => void | Promise<void>, options: TestOptions, name?: string): Promise<void>;
  /**
   * Creates a new test that will be skipped.
   * @param fn - The test function
   * @param name - The name of the test
   * @param options - The test options
   */
  skip(
    fn: (t: Tester) => void | Promise<void>,
    name?: string,
    options?: TestOptions
  ): Promise<void>;
  /**
   * Creates a new test that will be skipped.
   * @param options - The test options
   * @param fn - The test function
   * @param name - The name of the test
   */
  skip(options: TestOptions, fn: (t: Tester) => void | Promise<void>, name?: string): Promise<void>;
  /**
   * Creates a new test that will be skipped.
   * @param options - The test options
   * @param name - The name of the test
   * @param fn - The test function
   */
  skip(
    options: TestOptions,
    name?: string,
    fn?: (t: Tester) => void | Promise<void>
  ): Promise<void>;

  /**
   * Creates a new test that will be TODO.
   * @param name - The name of the test
   * @param fn - The test function
   * @param options - The test options
   */
  todo(name: string, fn: (t: Tester) => void | Promise<void>, options?: TestOptions): Promise<void>;
  /**
   * Creates a new test that will be TODO.
   * @param name - The name of the test
   * @param options - The test options
   * @param fn - The test function
   */
  todo(
    name: string,
    options?: TestOptions,
    fn?: (t: Tester) => void | Promise<void>
  ): Promise<void>;
  /**
   * Creates a new test that will be TODO.
   * @param fn - The test function
   * @param options - The test options
   * @param name - The name of the test
   */
  todo(fn: (t: Tester) => void | Promise<void>, options: TestOptions, name?: string): Promise<void>;
  /**
   * Creates a new test that will be TODO.
   * @param fn - The test function
   * @param name - The name of the test
   * @param options - The test options
   */
  todo(
    fn: (t: Tester) => void | Promise<void>,
    name?: string,
    options?: TestOptions
  ): Promise<void>;
  /**
   * Creates a new test that will be TODO.
   * @param options - The test options
   * @param fn - The test function
   * @param name - The name of the test
   */
  todo(options: TestOptions, fn: (t: Tester) => void | Promise<void>, name?: string): Promise<void>;
  /**
   * Creates a new test that will be TODO.
   * @param options - The test options
   * @param name - The name of the test
   * @param fn - The test function
   */
  todo(
    options: TestOptions,
    name?: string,
    fn?: (t: Tester) => void | Promise<void>
  ): Promise<void>;

  /**
   * Creates a new test that will be run as a promise.
   * Usually used for asynchronous tests that are based on callbacks. `fn` is expected to be
   * synchronous: it wires `resolve` and `reject` into callback-based code, and asynchronous logic
   * belongs in a plain test.
   * @param name - The name of the test
   * @param fn - The test function
   * @param options - The test options
   */
  asPromise(
    name: string,
    fn: (t: Tester, resolve: () => void, reject: (error: unknown) => void) => void,
    options?: TestOptions
  ): Promise<void>;
  /**
   * Creates a new test that will be run as a promise.
   * Usually used for asynchronous tests that are based on callbacks. `fn` is expected to be
   * synchronous: it wires `resolve` and `reject` into callback-based code, and asynchronous logic
   * belongs in a plain test.
   * @param name - The name of the test
   * @param options - The test options
   * @param fn - The test function
   */
  asPromise(
    name: string,
    options?: TestOptions,
    fn?: (t: Tester, resolve: () => void, reject: (error: unknown) => void) => void
  ): Promise<void>;
  /**
   * Creates a new test that will be run as a promise.
   * Usually used for asynchronous tests that are based on callbacks. `fn` is expected to be
   * synchronous: it wires `resolve` and `reject` into callback-based code, and asynchronous logic
   * belongs in a plain test.
   * @param fn - The test function
   * @param options - The test options
   * @param name - The name of the test
   */
  asPromise(
    fn: (t: Tester, resolve: () => void, reject: (error: unknown) => void) => void,
    options: TestOptions,
    name?: string
  ): Promise<void>;
  /**
   * Creates a new test that will be run as a promise.
   * Usually used for asynchronous tests that are based on callbacks. `fn` is expected to be
   * synchronous: it wires `resolve` and `reject` into callback-based code, and asynchronous logic
   * belongs in a plain test.
   * @param fn - The test function
   * @param name - The name of the test
   * @param options - The test options
   */
  asPromise(
    fn: (t: Tester, resolve: () => void, reject: (error: unknown) => void) => void,
    name?: string,
    options?: TestOptions
  ): Promise<void>;
  /**
   * Creates a new test that will be run as a promise.
   * Usually used for asynchronous tests that are based on callbacks. `fn` is expected to be
   * synchronous: it wires `resolve` and `reject` into callback-based code, and asynchronous logic
   * belongs in a plain test.
   * @param options - The test options
   * @param fn - The test function
   * @param name - The name of the test
   */
  asPromise(
    options: TestOptions,
    fn: (t: Tester, resolve: () => void, reject: (error: unknown) => void) => void,
    name?: string
  ): Promise<void>;
  /**
   * Creates a new test that will be run as a promise.
   * Usually used for asynchronous tests that are based on callbacks. `fn` is expected to be
   * synchronous: it wires `resolve` and `reject` into callback-based code, and asynchronous logic
   * belongs in a plain test.
   * @param options - The test options
   * @param name - The name of the test
   * @param fn - The test function
   */
  asPromise(
    options: TestOptions,
    name?: string,
    fn?: (t: Tester, resolve: () => void, reject: (error: unknown) => void) => void
  ): Promise<void>;

  // hooks

  /**
   * Registers a function that will be called before all 1st-level embedded tests in the current scope.
   * @param fn a hook function
   */
  beforeAll(fn: () => void | Promise<void>): void;

  /**
   * Registers a function that will be called after all 1st-level embedded tests in the current scope.
   * @param fn a hook function
   */
  afterAll(fn: () => void | Promise<void>): void;

  /**
   * Registers a function that will be called before each 1st-level embedded test in the current scope.
   * @param fn a hook function
   */
  beforeEach(fn: () => void | Promise<void>): void;

  /**
   * Registers a function that will be called after each 1st-level embedded test in the current scope.
   * @param fn a hook function
   */
  afterEach(fn: () => void | Promise<void>): void;

  /**
   * Registers a function that will be called before all 1st-level embedded tests in the current scope. An alias for `beforeAll()`.
   * @param fn a hook function
   */
  before(fn: () => void | Promise<void>): void;

  /**
   * Registers a function that will be called after all 1st-level embedded tests in the current scope. An alias for `afterAll()`.
   * @param fn a hook function
   */
  after(fn: () => void | Promise<void>): void;
}

/**
 * The main function used to define tests. When called inside a test body, it delegates to the current tester.
 * Many other functions are defined as properties of this function.
 */
export declare const test: Test;

/**
 * An alias for `test`. When called inside a test body, it delegates to the current tester.
 */
export declare const suite: Test;

/**
 * An alias for `test`. When called inside a test body, it delegates to the current tester.
 */
export declare const describe: Test;

/**
 * An alias for `test`. When called inside a test body, it delegates to the current tester.
 */
export declare const it: Test;

/**
 * Registers a function that will be called before all 1st-level embedded tests in the current scope.
 * When called inside a test body, delegates to the current tester.
 * @param fn a hook function
 */
export declare const beforeAll: typeof test.beforeAll;

/**
 * Registers a function that will be called after all 1st-level embedded tests in the current scope.
 * When called inside a test body, delegates to the current tester.
 * @param fn a hook function
 */
export declare const afterAll: typeof test.afterAll;

/**
 * Registers a function that will be called before each 1st-level embedded test in the current scope.
 * When called inside a test body, delegates to the current tester.
 * @param fn a hook function
 */
export declare const beforeEach: typeof test.beforeEach;

/**
 * Registers a function that will be called after each 1st-level embedded test in the current scope.
 * When called inside a test body, delegates to the current tester.
 * @param fn a hook function
 */
export declare const afterEach: typeof test.afterEach;

/**
 * Registers a function that will be called before all 1st-level embedded tests in the current scope. An alias for `beforeAll()`.
 * When called inside a test body, delegates to the current tester.
 * @param fn a hook function
 */
export declare const before: typeof test.before;

/**
 * Registers a function that will be called after all 1st-level embedded tests in the current scope. An alias for `afterAll()`.
 * When called inside a test body, delegates to the current tester.
 * @param fn a hook function
 */
export declare const after: typeof test.after;

/**
 * Idempotently install a method on `Tester.prototype` so it appears as a
 * method on every tester instance (`t.<name>(...)`). Same name + same function
 * is a no-op (allows duplicate side-effect imports). Same name + a different
 * function throws so collisions surface loudly.
 *
 * Usage from a plugin module (e.g., `tape-six-spawn`):
 *
 * ```ts
 * import {registerTesterMethod} from 'tape-six/Tester.js';
 *
 * declare module 'tape-six' {
 *   interface Tester {
 *     spawnBin(bin: string, args: string[]): Promise<{code: number; stdout: string; stderr: string}>;
 *   }
 * }
 *
 * registerTesterMethod('spawnBin', async function (bin, args) { ... });
 * ```
 *
 * @param name - non-empty method name
 * @param fn - function to install on `Tester.prototype`
 */
export declare const registerTesterMethod: (name: string, fn: (...args: any[]) => any) => void;

/**
 * Descriptor passed to `Tester.reportAssertion`. The verdict comes from `ok`;
 * `operator`/`expected`/`actual` are optional reporter metadata (omit them for
 * a plain truthy assertion). Formed by integration code, not end users.
 */
export declare interface TesterAssertion {
  /** Pass/fail verdict — a falsy value fails the assertion. */
  ok: unknown;
  /** Message shown on failure. */
  message?: string;
  /** An `Error` whose stack locates the assertion's source. */
  marker?: Error;
  /** Operator label for the reporter (defaults to `'ok'`). */
  operator?: string;
  /** Expected value, for the reporter's diff. */
  expected?: unknown;
  /** Actual value, for the reporter's diff. */
  actual?: unknown;
}

/**
 * Returns the innermost currently-running tester (top of the active test
 * stack), or `null` when no test is executing. Lets ambient code — such as the
 * `tape-six-invariant` host adapter — route assertions to the current test.
 */
export declare const getTester: () => Tester | null;

export default test;
