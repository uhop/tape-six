import test from '../index.js';
import {Tester} from '../src/Tester.js';

class SpyReporter {
  constructor() {
    this.reports = [];
    this.timer = {now: () => 0};
  }
  report(event) {
    this.reports.push(event);
  }
}

const verdicts = run => {
  const reporter = new SpyReporter();
  run(new Tester(0, reporter));
  return reporter.reports.map(r => !!r.fail);
};

test('pass always passes, fail always fails', t => {
  t.deepEqual(
    verdicts(sub => {
      sub.pass();
      sub.fail();
    }),
    [false, true]
  );
});

test('ok and notOk follow truthiness', t => {
  t.deepEqual(
    verdicts(sub => {
      sub.ok(1);
      sub.ok('x');
      sub.ok({});
      sub.ok(0);
      sub.ok('');
      sub.ok(null);
      sub.ok(undefined);
      sub.ok(NaN);
    }),
    [false, false, false, true, true, true, true, true]
  );
  t.deepEqual(
    verdicts(sub => {
      sub.notOk(0);
      sub.notOk('');
      sub.notOk(null);
      sub.notOk(1);
      sub.notOk('x');
      sub.notOk({});
    }),
    [false, false, false, true, true, true]
  );
});

test('error fails on any truthy value', t => {
  t.deepEqual(
    verdicts(sub => {
      sub.error(null);
      sub.error(undefined);
      sub.error(new Error('x'));
      sub.error('x');
      sub.error({code: 'E'});
    }),
    [false, false, true, true, true]
  );
});

test('strictEqual compares primitives strictly and objects by identity', t => {
  const object = {};
  t.deepEqual(
    verdicts(sub => {
      sub.strictEqual(1, 1);
      sub.strictEqual(object, object);
      sub.strictEqual(1, '1');
      sub.strictEqual({}, {});
    }),
    [false, false, true, true]
  );
  t.deepEqual(
    verdicts(sub => {
      sub.notStrictEqual(1, '1');
      sub.notStrictEqual({}, {});
      sub.notStrictEqual(1, 1);
      sub.notStrictEqual(object, object);
    }),
    [false, false, true, true]
  );
});

test('strictEqual is === except that NaN equals NaN', t => {
  t.deepEqual(
    verdicts(sub => {
      sub.strictEqual(NaN, NaN);
      sub.strictEqual(-0, 0);
      sub.notStrictEqual(NaN, NaN);
      sub.notStrictEqual(-0, 0);
    }),
    [false, false, true, true]
  );
});

test('looseEqual and notLooseEqual use ==', t => {
  t.deepEqual(
    verdicts(sub => {
      sub.looseEqual(1, '1');
      sub.looseEqual(null, undefined);
      sub.looseEqual(1, 2);
      sub.notLooseEqual(1, 2);
      sub.notLooseEqual(1, '1');
    }),
    [false, false, true, false, true]
  );
});

test('deepEqual is strict, deepLooseEqual is loose', t => {
  t.deepEqual(
    verdicts(sub => {
      sub.deepEqual({a: [1, {b: 2}]}, {a: [1, {b: 2}]});
      sub.deepEqual([1], ['1']);
      sub.deepEqual({a: 1}, {a: 1, b: 2});
      sub.notDeepEqual([1], ['1']);
      sub.notDeepEqual([1], [1]);
    }),
    [false, true, true, false, true]
  );
  t.deepEqual(
    verdicts(sub => {
      sub.deepLooseEqual([1], ['1']);
      sub.deepLooseEqual([1], [2]);
      sub.notDeepLooseEqual([1], [2]);
      sub.notDeepLooseEqual([1], ['1']);
    }),
    [false, true, false, true]
  );
});

test('matchString and doesNotMatchString test the string against the RegExp', t => {
  t.deepEqual(
    verdicts(sub => {
      sub.matchString('abc', /b/);
      sub.matchString('abc', /^b$/);
      sub.doesNotMatchString('abc', /x/);
      sub.doesNotMatchString('abc', /b/);
    }),
    [false, true, false, true]
  );
});

test('doesNotMatch fails when the pattern matches', t => {
  t.deepEqual(
    verdicts(sub => {
      sub.doesNotMatch({a: 1}, {a: 2});
      sub.doesNotMatch({a: 1, b: 2}, {a: 1});
    }),
    [false, true]
  );
});

for (const flags of ['g', 'y', 'gy']) {
  test(`string assertions can reuse a /${flags} RegExp without changing lastIndex`, t => {
    for (const lastIndex of [0, 2]) {
      const regexp = new RegExp('abc', flags);
      regexp.lastIndex = lastIndex;
      t.deepEqual(
        verdicts(sub => {
          for (let i = 0; i < 2; ++i) {
            sub.matchString('abc', regexp);
            t.equal(regexp.lastIndex, lastIndex, 'a match preserves the caller position');
            sub.doesNotMatchString('abc', regexp);
            t.equal(regexp.lastIndex, lastIndex, 'a negative assertion preserves it too');
            sub.doesNotMatchString('xyz', regexp);
            t.equal(regexp.lastIndex, lastIndex, 'a mismatch preserves it too');
          }
        }),
        [false, true, false, false, true, false]
      );
    }
  });
}

test('string assertions preserve sticky matching and restore lastIndex if exec throws', t => {
  const regexp = /b/y;
  regexp.lastIndex = 1;
  t.deepEqual(
    verdicts(sub => sub.matchString('ab', regexp)),
    [true]
  );
  t.equal(regexp.lastIndex, 1);
  const boom = new Error('exec failed');
  regexp.exec = () => {
    regexp.lastIndex = 7;
    throw boom;
  };
  t.equal(
    t.throws(() => verdicts(sub => sub.matchString('ab', regexp))),
    boom
  );
  t.equal(regexp.lastIndex, 1);
});
