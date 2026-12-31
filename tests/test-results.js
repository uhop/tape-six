import test from '../index.js';
import Results from '../src/utils/results.js';

const run = (events, expected) => {
  const added = [],
    updates = [],
    drawn = [],
    replaced = [],
    results = new Results({
      draw: ({files}) => drawn.push([...files.keys()]),
      replace: file => replaced.push(file.name + ': ' + file.state),
      add: (event, file) => added.push({...event, file: file?.name}),
      update: ({counts, isRunning}) => updates.push({...counts, isRunning})
    });
  if (expected) results.start(expected);
  events.forEach(event => results.report(event));
  return {results, added, updates, drawn, replaced};
};

const file = (name, events, end) => [
  {type: 'test', test: 0, name: 'FILE: /' + name},
  ...events,
  {type: 'end', test: 0, name: 'FILE: /' + name, diffTime: 5, ...end}
];

const whole = events => [
  {type: 'test', test: 0, name: ''},
  ...events,
  {type: 'end', test: 0, name: ''}
];

test('the record of a run', async t => {
  await t.test('keeps each file apart', t => {
    const {results} = run(
      whole([
        ...file('tests/a.js', [
          {type: 'test', test: 1, name: 'one'},
          {type: 'assert', test: 1, name: 'fine'},
          {type: 'assert', test: 1, name: 'left out', fail: true, skip: true},
          {type: 'end', test: 1, name: 'one'}
        ]),
        ...file(
          'tests/b.js',
          [
            {type: 'test', test: 1, name: 'one'},
            {type: 'assert', test: 1, name: 'wrong', fail: true},
            {type: 'assert', test: 1, name: 'to do', fail: true, todo: true},
            {type: 'end', test: 1, name: 'one', fail: true}
          ],
          {fail: true}
        )
      ])
    );
    const a = results.files.get('tests/a.js'),
      b = results.files.get('tests/b.js');
    t.deepEqual([...results.files.keys()], ['tests/a.js', 'tests/b.js']);
    t.equal(a.state, 'passed');
    t.equal(a.time, 5);
    t.deepEqual(a.counts, {tests: 1, asserts: 2, failed: 0, skipped: 1, todo: 0});
    t.equal(b.state, 'failed');
    t.deepEqual(b.counts, {tests: 1, asserts: 2, failed: 1, skipped: 0, todo: 1});
    t.deepEqual(results.counts, {tests: 2, asserts: 4, failed: 1, skipped: 1, todo: 1});
    t.deepEqual(
      b.events.map(event => event.state).filter(state => state),
      ['failed', 'failed'],
      'the end of a test says how it went'
    );
  });

  await t.test('tells the view what happens', t => {
    const {added, updates} = run(
      whole(
        file('tests/a.js', [
          {type: 'comment', test: 0, name: 'a note'},
          {type: 'assert', test: 0, name: 'fine'}
        ])
      ),
      ['tests/a.js']
    );
    t.deepEqual(
      added.map(event => event.type),
      ['test', 'comment', 'assert', 'end']
    );
    t.equal(updates[0].isRunning, true);
    t.equal(updates.at(-1).isRunning, false);
    t.equal(updates.at(-1).asserts, 1);
  });

  await t.test('knows the files before they run', t => {
    const states = results => [...results.files.values()].map(file => file.state),
      names = ['tests/a.js', 'tests/b.js'],
      {results, drawn} = run(
        file('tests/a.js', [{type: 'test', test: 1, name: 'one'}]).slice(0, -1),
        names
      );
    t.deepEqual(states(results), ['running', 'waiting']);
    t.deepEqual(drawn, [names], 'the list is drawn once');
    t.equal(results.reported, 0);

    results.report({type: 'terminated', test: 0});
    results.report({type: 'end', test: 0, name: ''});
    t.deepEqual(states(results), ['stopped', 'idle'], 'a run that ended has nothing waiting');
  });

  await t.test('takes a run after another', t => {
    const pass = name => file(name, [{type: 'assert', test: 0, name: 'fine'}]),
      fail = name =>
        file(name, [{type: 'assert', test: 0, name: 'wrong', fail: true}], {fail: true}),
      {results, drawn, replaced} = run(whole([...fail('a.js'), ...pass('b.js'), ...fail('c.js')]), [
        'a.js',
        'b.js',
        'c.js'
      ]),
      again = names => {
        replaced.length = 0;
        results.start(names);
      };
    t.deepEqual(results.select('failed'), ['a.js', 'c.js']);
    t.match(results.counts, {asserts: 3, failed: 2});
    t.deepEqual(results.states, {passed: 1, failed: 2, stopped: 0});

    again(results.select('failed'));
    t.deepEqual(replaced, ['a.js: waiting', 'c.js: waiting'], 'the others keep their results');
    t.match(results.counts, {asserts: 1, failed: 0}, 'old failures are forgotten at once');
    whole(pass('a.js')).forEach(event => results.report(event));
    t.deepEqual(
      replaced.slice(2),
      ['c.js: failed'],
      'a file that did not start gets its result back'
    );
    t.match(results.counts, {asserts: 3, failed: 1});
    t.deepEqual(results.states, {passed: 2, failed: 1, stopped: 0});
    t.equal(results.files.get('a.js').events.length, 3, 'nothing of the first run is left');
    t.equal(drawn.length, 1);
  });

  await t.test('hands over each file that ends by itself', t => {
    const ended = [],
      nothing = () => {},
      results = new Results(
        {draw: nothing, replace: nothing, add: nothing, update: nothing},
        file => ended.push(file.name + ': ' + file.state + ', ' + file.events.length)
      );
    whole([
      ...file('a.js', []),
      ...file('b.js', [{type: 'assert', test: 0, name: 'wrong', fail: true}], {fail: true}),
      ...file('c.js', [], {stopped: true}),
      {type: 'test', test: 0, name: 'FILE: /d.js'},
      {type: 'terminated', test: 0}
    ]).forEach(event => results.report(event));
    t.deepEqual(ended, ['a.js: passed, 2', 'b.js: failed, 3'], 'with all that it reported');
  });

  await t.test('forgets a bail-out when its file runs again', t => {
    const {results} = run(
      whole(file('a.js', [{type: 'bail-out', test: 0, name: 'no database'}], {fail: true})),
      ['a.js']
    );
    t.equal(results.isBailedOut, true, 'it outlives the run');
    results.start(['a.js']);
    t.equal(results.isBailedOut, false);
  });

  await t.test('adds files with no result', t => {
    const {results, drawn} = run([]);
    results.add(['a.js', 'b.js']);
    results.add(['b.js']);
    results.add(['b.js', 'c.js']);
    t.deepEqual([...results.files.keys()], ['a.js', 'b.js', 'c.js']);
    t.equal(drawn.length, 2, 'the list is drawn when it changes');
    t.deepEqual(results.states, {passed: 0, failed: 0, stopped: 0});
  });

  await t.test('keeps times and what a test prints', t => {
    const {results, added} = run([
      {type: 'test', test: 0, name: ''},
      ...file('tests/a.js', [
        {type: 'test', test: 1, name: 'one'},
        {type: 'console', name: 'hello', data: {method: 'warn'}},
        {type: 'end', test: 1, name: 'one', diffTime: 3}
      ]),
      {type: 'end', test: 0, name: '', diffTime: 9}
    ]);
    t.equal(results.time, 9);
    t.equal(results.reported, 1);
    t.deepEqual(added[2], {type: 'console', name: 'hello', method: 'warn', file: 'tests/a.js'});
    t.equal(added[3].time, 3);
  });

  await t.test('takes the events of a server', t => {
    const {added, results} = run([
      ...file('tests/a.js', [{type: 'stdout', name: 'printed by hand', skip: false}]),
      {
        type: 'assert',
        test: 1,
        name: 'wrong',
        fail: true,
        marker: {},
        stackList: ['one (a.js:1:2)', 'two (b.js:3:4)']
      }
    ]);
    t.match(added[1], {type: 'console', method: 'stdout', name: 'printed by hand'});
    t.equal(added[1].file, undefined, 'any of the running files can have written it');
    t.equal(results.files.get('tests/a.js').events.length, 2);
    t.equal(added[3].stack, 'at one (a.js:1:2)\nat two (b.js:3:4)');
  });

  await t.test('keeps a failure that no file holds', t => {
    const {results} = run([
      ...file('tests/a.js', []),
      {type: 'assert', test: 1, name: 'LATE', fail: true}
    ]);
    t.equal(results.counts.failed, 1);
    t.deepEqual(
      results.loose.events.map(event => event.name),
      ['LATE']
    );
    t.equal(results.files.get('tests/a.js').counts.failed, 0);
  });

  await t.test('keeps no object of the test', t => {
    const {results} = run(
      file('tests/a.js', [
        {type: 'comment', test: 0, name: 'a note', marker: new Error()},
        {type: 'assert', test: 0, name: 'fine', marker: new Error(), data: {}},
        {
          type: 'assert',
          test: 0,
          name: 'wrong',
          fail: true,
          operator: 'equal',
          expected: '1',
          actual: '2',
          at: 'here',
          marker: new Error('where'),
          data: {},
          stackList: ['here']
        }
      ])
    );
    const {events} = results.files.get('tests/a.js');
    t.equal(events.length, 5);
    t.ok(
      events.every(event => Object.values(event).every(value => typeof value != 'object')),
      'texts, numbers, and flags alone'
    );
    t.matchString(events[3].stack, /./, 'a failure keeps its stack as text');
    t.notOk('stack' in events[2]);
  });

  await t.test('knows of a bail-out', t => {
    const {results} = run(file('tests/a.js', [{type: 'bail-out', test: 0, name: 'no database'}]));
    t.equal(results.isBailedOut, true);
    t.equal(results.counts.asserts, 0);
  });

  await t.test('counts an AssertionError as a failed assertion', t => {
    const {results, added} = run(
      file(
        'tests/a.js',
        [{type: 'assertion-error', test: 0, name: 'AssertionError: no', fail: true, error: '{}'}],
        {fail: true}
      )
    );
    t.equal(results.counts.asserts, 1);
    t.equal(results.counts.failed, 1);
    t.equal(added[1].error, '{}');
  });

  await t.test('knows a stopped test from a passed one', t => {
    const {added} = run(
      file(
        'tests/a.js',
        [
          {type: 'test', test: 1, name: 'one'},
          {type: 'end', test: 1, name: 'one', stopped: true},
          {type: 'test', test: 2, name: 'two'},
          {type: 'end', test: 2, name: 'two', stopped: true, fail: true}
        ],
        {stopped: true, fail: true}
      )
    );
    t.deepEqual(
      added.filter(event => event.type === 'end').map(event => event.state),
      ['stopped', 'failed', 'failed']
    );
  });

  await t.test('closes what a killed file left open', t => {
    const hung = (name, ...events) => [
      {type: 'test', test: 0, name: 'FILE: /' + name},
      {type: 'test', test: 1, name: 'done'},
      {type: 'assert', test: 1, name: 'fine'},
      {type: 'end', test: 1, name: 'done'},
      {type: 'test', test: 2, name: 'hangs'},
      ...events,
      {type: 'terminated', test: 0}
    ];
    const {results, added} = run(
      whole([
        ...hung('tests/quiet.js'),
        ...hung('tests/failed.js', {type: 'assert', test: 2, name: 'wrong', fail: true}),
        ...hung('tests/bailed.js', {type: 'bail-out', test: 2, name: 'no database'}),
        ...file('tests/next.js', [])
      ])
    );
    t.deepEqual(
      [...results.files.values()].map(({name, state}) => [name, state]),
      [
        ['tests/quiet.js', 'stopped'],
        ['tests/failed.js', 'failed'],
        ['tests/bailed.js', 'failed'],
        ['tests/next.js', 'passed']
      ]
    );
    t.deepEqual(
      added.filter(event => event.type === 'end').map(event => event.state),
      [
        'passed',
        'stopped',
        'stopped',
        'passed',
        'failed',
        'failed',
        'passed',
        'failed',
        'failed',
        'passed'
      ]
    );
    t.equal(results.isRunning, false);
  });
});
