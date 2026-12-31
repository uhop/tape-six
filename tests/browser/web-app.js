import test from '../../index.js';

const dir = 'tests/browser/fixtures/';

const openFrame = src => {
  const iframe = document.createElement('iframe');
  iframe.src = src;
  document.body.append(iframe);
  return iframe;
};

const heard = (target, type) =>
  new Promise(resolve => target.addEventListener(type, resolve, {once: true}));

// what a person can do on the page, and what it shows; `ended` resolves to the verdict of a run
const openPage = async (search, {isRunning = true} = {}) => {
  const iframe = openFrame('/web-app/' + search),
    window = iframe.contentWindow,
    nextVerdict = () => new Promise(resolve => (window.__tape6_reportResults = resolve)),
    verdict = isRunning ? await nextVerdict() : await heard(iframe, 'load').then(() => null),
    page = iframe.contentDocument,
    text = selector => page.querySelector(selector).textContent,
    row = file => page.querySelector(`[data-file="${dir + file}"]`);
  return {
    verdict,
    page,
    window,
    text,
    row,
    total: name => text(`#verdict [data-total='${name}']`),
    state: file => row(file).className.replace(/^file /, ''),
    press: selector => page.querySelector(selector).click(),
    run: selector => {
      const ended = nextVerdict();
      page.querySelector(selector).click();
      return ended;
    },
    openFile: file => {
      const opened = heard(row(file), 'toggle');
      row(file).querySelector('summary').click();
      return opened;
    }
  };
};

const openFiles = (...files) => openPage('?' + files.map(file => 'q=/' + dir + file).join('&'));

const until = async condition => {
  while (!condition()) await new Promise(resolve => setTimeout(resolve, 20));
};

// the page keeps its settings where the page that runs this test may keep its own
const keepSettings = async fn => {
  const names = ['tape6.theme', 'tape6.layout'],
    values = names.map(name => localStorage.getItem(name));
  names.forEach(name => localStorage.removeItem(name));
  try {
    return await fn();
  } finally {
    names.forEach((name, i) =>
      values[i] === null ? localStorage.removeItem(name) : localStorage.setItem(name, values[i])
    );
  }
};

test('a hung file ends its run', {timeout: 20000}, async t => {
  const iframe = openFrame('/' + dir + 'load-errors/host.html');
  await new Promise(resolve => (iframe.onload = resolve));
  const events = await iframe.contentWindow.runFiles(
    ['web-app/hangs.js', 'web-app/fails-late.js'].map(file => dir + file),
    {par: 2, flags: 'O', graceTimeout: 200, startTimeout: 10000}
  );
  t.deepEqual(
    events.filter(event => event.type === 'terminated').map(event => event.test),
    [0],
    'the hung file is closed for it'
  );
  t.ok(
    events.some(event => event.name === 'failed late'),
    'the other file is reported'
  );
});

test('the page shows why a run bailed out', {timeout: 20000}, t =>
  keepSettings(async () => {
    const {verdict, text, row} = await openFiles('web-app/bails-out.js');
    t.equal(verdict, 'failure');
    t.equal(text('.report .bail-out'), 'Bail out! no database');
    t.equal(text('#verdict strong'), 'Need some work');
    t.equal(row('web-app/bails-out.js').querySelector('small').textContent, 'bailed out');
  })
);

test('the page counts and shows a thrown AssertionError', {timeout: 20000}, t =>
  keepSettings(async () => {
    const {verdict, text, total, page, press, window} = await openFiles(
      'web-app/assertion-error.js'
    );
    t.equal(verdict, 'failure');
    t.equal(text('#verdict strong'), 'Need some work');
    t.equal(total('failed'), '1');
    t.matchString(text('.report .failure'), /expected 1 to equal 2/);
    t.equal(text('.report .failure del'), '- 2\n');
    t.equal(text('.report .failure ins'), '+ 1\n');

    const isShown = selector => page.querySelector(selector).getClientRects().length > 0,
      pressAll = () =>
        ['showData', 'showStack', 'failureOnly'].forEach(name => press(`[name='${name}']`)),
      {search} = window.location;
    t.deepEqual(['.values', '.stack', 'li.passed'].map(isShown), [true, false, true]);
    pressAll();
    t.deepEqual(['.values', '.stack', 'li.passed'].map(isShown), [false, true, false], 'switched');
    t.equal(window.location.search, search + '&flags=dSF', 'the address follows');
    pressAll();
    t.equal(window.location.search, search);
  })
);

test('the page shows what a test prints', {timeout: 20000}, t =>
  keepSettings(async () => {
    for (const name of ['web-app/prints.js', 'web-app/prints.html']) {
      const {verdict, page, openFile} = await openFiles(name);
      t.equal(verdict, 'success', name);
      await openFile(name);
      t.deepEqual(
        [...page.querySelectorAll('.report .name, .report .console')].map(node => node.textContent),
        ['log: at load', 'prints', 'before', 'warn: 1 of 2 {"a":1}', 'after'],
        name + ': in order, with the values filled in'
      );
    }
  })
);

test('the page has two layouts, and picks a file by its address', {timeout: 20000}, t =>
  keepSettings(async () => {
    const passes = 'web-app/prints.js',
      fails = 'web-app/assertion-error.js',
      {page, text, window, press, row} = await openFiles(passes, fails),
      choose = name => press(`[name='layout'][value='${name}']`);
    t.deepEqual(
      [passes, fails].map(name => row(name).open),
      [false, true],
      'a failed file opens by itself'
    );

    choose('side');
    t.equal(localStorage.getItem('tape6.layout'), 'side');
    t.equal(text('#detail h2'), dir + fails, 'the failed file comes first');

    const picked = heard(window, 'hashchange');
    row(passes).querySelector('a').click();
    await picked;
    t.equal(decodeURIComponent(window.location.hash), '#' + dir + passes);
    t.equal(text('#detail h2'), dir + passes);
    t.equal(page.querySelectorAll('#list [aria-current]').length, 1);

    choose('');
    t.equal(localStorage.getItem('tape6.layout'), null);
    t.ok(row(passes).open, 'the picked file stays open');
    t.equal(page.querySelector('#detail').hidden, true);
  })
);

test('a test page has a window of an ordinary size', {timeout: 20000}, async t => {
  const {verdict, row, openFile} = await openFiles('web-app/window.js', 'web-app/window.html'),
    getLinks = async file => {
      await openFile(file);
      return Object.fromEntries(
        [...row(file).querySelectorAll('.links a')].map(link => [
          link.textContent,
          link.getAttribute('href')
        ])
      );
    };
  t.equal(verdict, 'success');
  t.equal(
    (await getLinks('web-app/window.html'))['Open the page'],
    '/' + dir + 'web-app/window.html',
    'the page itself'
  );
  t.notOk('Open the page' in (await getLinks('web-app/window.js')), 'a script has no page');
});

test('the totals keep their place while a run goes on', {timeout: 20000}, async t => {
  const {page, window} = await openPage('?view=files', {isRunning: false}),
    total = name => page.querySelector(`#verdict [data-total='${name}']`),
    names = ['files', 'tests', 'asserts', 'time'],
    show = (...values) => names.forEach((name, i) => (total(name).textContent = values[i])),
    getTop = () => total('files').getBoundingClientRect().top,
    moved = [];
  await until(() => page.querySelector('.file'));
  for (let width = 700; width <= 1100; width += 10) {
    window.frameElement.style.width = width + 'px';
    show('1', '0', '0', '');
    const top = getTop();
    show('123', '12,345', '123,456', '153.4ms');
    if (getTop() !== top) moved.push(width);
  }
  t.deepEqual(moved, [], 'at any width of the window');
});

test('an address opens its file', {timeout: 20000}, t =>
  keepSettings(async () => {
    const passes = 'web-app/prints.js',
      {row, verdict} = await openPage('?q=/' + dir + passes + '#' + dir + passes);
    t.equal(verdict, 'success');
    t.ok(row(passes).open, 'though it did not fail');
  })
);

test('the theme changes the page alone', {timeout: 20000}, t =>
  keepSettings(async () => {
    const isDark = '(prefers-color-scheme: dark)',
      theme = matchMedia(isDark).matches ? 'light' : 'dark';
    localStorage.setItem('tape6.theme', theme);
    const {page, text, press, openFile} = await openFiles('web-app/scheme.js');
    t.equal(page.documentElement.dataset.theme, theme, 'kept from the last time');
    await openFile('web-app/scheme.js');
    t.equal(
      text('.report .comment'),
      matchMedia(isDark).matches ? 'dark' : 'light',
      'a test sees the scheme of the system'
    );

    press("[name='theme'][value='']");
    t.equal(page.documentElement.dataset.theme, undefined);
    t.equal(localStorage.getItem('tape6.theme'), null);
  })
);

test('files are selected first, and run on demand', {timeout: 20000}, t =>
  keepSettings(async () => {
    const {page, text, window, press} = await openPage('?view=files', {
        isRunning: false
      }),
      button = name => page.querySelector(`#controls [name='${name}']`),
      tick = entry => press(`[name='q'][value='${entry}']`);
    await until(() => !button('run').disabled);
    t.equal(text('h1'), 'tape-six', "the project's name");
    t.equal(text('#verdict strong'), 'Nothing has run');
    t.matchString(button('run').textContent, /^Run all \d+ files$/);
    t.deepEqual(
      [...page.querySelectorAll('#groups input')].map(node => node.value),
      ['@tests', '@browser']
    );

    const files = ['tests/test-sample.js', 'tests/test-deep-equal.js'];
    files.forEach(tick);
    await until(() => button('run').textContent === 'Run 2 files');
    t.equal(window.location.search, '?view=files&q=' + files.join('&q='));
    tick(files[1]);
    await until(() => button('run').textContent === 'Run 1 file');
    press("[name='clear']");
    await until(() => button('run').textContent.startsWith('Run all'));
    t.equal(window.location.search, '?view=files');

    const search = page.querySelector("[type='search']");
    search.value = 'DEEP';
    search.dispatchEvent(new window.Event('input', {bubbles: true}));
    t.deepEqual(
      [...page.querySelectorAll('.file')]
        .filter(node => node.getClientRects().length)
        .map(node => node.dataset.file),
      [files[1]],
      'a part of a name finds its file'
    );
    t.equal(text('#verdict strong'), 'Nothing has run', 'nothing has started by itself');
  })
);

test('failed files run again, and a run can be stopped', {timeout: 30000}, t =>
  keepSettings(async () => {
    const fickle = 'web-app/fails-once.js',
      passes = 'web-app/prints.js',
      waits = 'web-app/waits.js',
      {verdict, page, total, run, state, row} = await openFiles(fickle, passes),
      button = name => page.querySelector(`#controls [name='${name}']`);
    t.equal(verdict, 'failure');
    t.deepEqual([fickle, passes].map(state), ['failed', 'passed']);
    t.equal(button('failed').textContent, 'Run failed (1)');
    const asserts = total('asserts');

    t.equal(await run("#controls [name='failed']"), 'success');
    t.deepEqual([fickle, passes].map(state), ['passed', 'passed']);
    t.equal(total('asserts'), asserts, 'the other file keeps its result');
    t.equal(total('failed'), '0');
    t.equal(button('failed').disabled, true);
    t.notOk(row(fickle).querySelector('.failure'), 'the open report is of the last run');

    const selected = await openFiles(waits, fickle),
      ended = selected.run("#controls [name='run']");
    await until(() => selected.state(waits) === 'running');
    t.equal(selected.state(fickle), 'waiting');
    selected.press("#controls [name='stop']");
    t.equal(await ended, 'failure', 'a stopped run is no success');
    t.deepEqual(
      [waits, fickle].map(selected.state),
      ['stopped', 'failed'],
      'a file that did not start shows what it showed before'
    );
  })
);

test('a wrong selection says what is wrong', {timeout: 20000}, t =>
  keepSettings(async () => {
    const {verdict, page, text} = await openPage('?q=tests/hoks.js');
    t.equal(verdict, 'failure');
    t.matchString(text('#problem'), /tests\/hoks\.js: not found/);
    t.equal(page.querySelector('#problem').hidden, false);
    t.equal(page.querySelector("#controls [name='run']").disabled, true);
  })
);

test('files run on the server, on demand', {timeout: 30000}, t =>
  keepSettings(async () => {
    const name = 'tests/test-sample.js',
      {page, text, window, press, run} = await openPage('?on=server&q=' + name, {isRunning: false}),
      button = page.querySelector("#controls [name='run']"),
      row = () => page.querySelector(`[data-file="${name}"]`);
    await until(() => button.textContent === 'Run 1 file');
    t.equal(text('#verdict strong'), 'Nothing has run', 'a link starts no program');
    t.matchString(text('#side'), /(?:Node|Bun|Deno) \d+\.\d+\S* on the server/);

    t.equal(await run("#controls [name='run']"), 'success');
    t.equal(row().className, 'file passed');
    t.equal(page.querySelectorAll('.test-iframe').length, 0, 'not in this browser');

    press("[name='on'][value='browser']");
    t.equal(window.location.search, '');
    await until(() => button.textContent.startsWith('Run all'));
    t.equal(row().className, 'file idle', 'each place has its own results');
  })
);

test('a late answer does not cover a newer table', {timeout: 20000}, async t => {
  const {window, page, press} = await openPage('?view=results', {isRunning: false}),
    head = () => page.querySelector('#results thead')?.textContent ?? '',
    about = () => page.querySelector('#results .about').textContent,
    {fetch} = window,
    held = [],
    ask = () => press("nav a[href*='results']"),
    answer = async (i, name) => {
      const counts = {tests: 1, asserts: 1, failed: 0, skipped: 0, todo: 0},
        result = {
          ...{environment: name + '-up', file: 'tests/test-sample.js', name, version: '1'},
          ...{
            system: 'Up',
            state: 'passed',
            counts,
            time: 1,
            date: '2026-12-31T00:00:00Z',
            code: ''
          }
        };
      held[i].resolve({ok: true, json: async () => ({code: '', results: [result]})});
      // the page draws in microtasks, so it is done by the next task
      await new Promise(resolve => setTimeout(resolve));
    };
  await until(about);
  window.fetch = (url, ...args) =>
    url === '/--results'
      ? new Promise((resolve, reject) => held.push({resolve, reject}))
      : fetch(url, ...args);

  ask();
  ask();
  await until(() => held.length === 2);
  await answer(1, 'newer');
  t.matchString(head(), /newer/);
  await answer(0, 'older');
  t.matchString(head(), /newer/, 'an older answer');

  ask();
  ask();
  await until(() => held.length === 4);
  await answer(3, 'newest');
  held[2].reject(new TypeError('no connection'));
  await new Promise(resolve => setTimeout(resolve));
  t.matchString(head(), /newest/);
  t.notOk(/does not answer/.test(about()), 'an older error');
});

test('the results of other browsers are compared', {timeout: 30000}, t =>
  keepSettings(async () => {
    const name = 'tests/test-sample.js',
      // its own column, or two runs of this test in one checkout meet
      version = String(Math.random()).slice(2, 10),
      slug = 'made-up-' + version,
      environment = '/--results/' + slug,
      list = async () => (await (await fetch('/--results')).json()).results,
      put = async body => {
        const {code} = await (await fetch('/--code')).json(),
          counts = {tests: 3, asserts: 5, failed: 2, skipped: 0, todo: 0},
          events = [
            {type: 'test', test: 0, name: 'FILE: /' + name},
            {type: 'comment', test: 0, name: 'what it said'},
            {type: 'end', test: 0, name: 'FILE: /' + name, state: 'failed'}
          ];
        return fetch(environment + '/' + encodeURIComponent(name), {
          method: 'PUT',
          body: JSON.stringify({
            ...{name: 'Made', version, system: 'Up', state: 'failed'},
            ...{arch: 'x64', host: 'devbox', about: 'Up 7\n16 threads'},
            ...{counts, time: 5, code, events},
            ...body
          })
        });
      };
    try {
      t.equal((await put()).status, 204);
      const {page, text, window, press} = await openPage('?view=results&q=' + name, {
          isRunning: false
        }),
        column = () =>
          [...page.querySelectorAll('thead th')].findIndex(node =>
            node.textContent.startsWith('Made ' + version)
          ),
        cell = () => page.querySelector('tbody tr').cells[column()];
      await until(() => column() > 0);
      t.equal(page.querySelector('main').hidden, true);
      t.equal(page.querySelectorAll('tbody tr').length, 1, 'the address narrows the rows');
      const head = page.querySelectorAll('thead th')[column()];
      t.matchString(head.textContent, /Up, x64devbox/);
      t.equal(head.querySelector('details p').textContent, 'Up 7\n16 threads');
      t.equal(cell().textContent, '✗ 2 failures');
      t.equal(cell().className, 'failed');

      cell().firstElementChild.click();
      await until(() => page.querySelector('.stored'));
      t.equal(decodeURIComponent(window.location.hash), '#' + slug + '/' + name);
      t.matchString(text('.stored'), /^Made \d+ on Up, devbox, .*2 failures in 3 tests, 5ms/);
      t.equal(text('.stored .comment'), 'what it said');
      press("[name='close']");
      t.equal(page.querySelector('.stored'), null);

      await put({code: 'other'});
      press("nav a[href*='results']");
      await until(() => cell()?.className === 'failed old');
      t.matchString(text('.about'), /Faded results are of other code/);

      press("nav a:not([href*='results'])");
      t.equal(page.querySelector('main').hidden, false, 'the tests are a click away');
      t.equal(window.location.search, '?q=' + name);

      press("nav a[href*='results']");
      await until(() => column() > 0);
      press(`[name='forget'][value='${slug}']`);
      await until(() => column() < 0);
      t.notOk((await list()).some(result => result.environment === slug));

      const fixture = 'web-app/prints.js';
      t.equal((await openFiles(fixture)).verdict, 'success');
      t.notOk(
        (await list()).some(result => result.file === dir + fixture),
        'a page in a frame keeps nothing'
      );
    } finally {
      await fetch(environment, {method: 'DELETE'});
    }
  })
);
