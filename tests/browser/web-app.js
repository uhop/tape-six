import test from '../../index.js';

const dir = 'tests/browser/fixtures/';

const openFrame = src => {
  const iframe = document.createElement('iframe');
  iframe.src = src;
  document.body.append(iframe);
  return iframe;
};

// opens the page itself, and waits for its verdict
const openPage = async (...files) => {
  const iframe = openFrame('/web-app/?' + files.map(file => 'q=/' + dir + file).join('&')),
    verdict = await new Promise(resolve => {
      iframe.contentWindow.__tape6_reportResults = resolve;
    }),
    page = iframe.contentDocument,
    text = selector => page.querySelector(selector).textContent,
    total = name => text(`#verdict [data-total='${name}']`);
  return {verdict, text, total, page, window: iframe.contentWindow};
};

const heard = (target, type) =>
  new Promise(resolve => target.addEventListener(type, resolve, {once: true}));

const openFile = page => {
  const file = page.querySelector('.file'),
    opened = heard(file, 'toggle');
  file.querySelector('summary').click();
  return opened;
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

test('the page shows why a run bailed out', {timeout: 20000}, async t => {
  const {verdict, text} = await keepSettings(() => openPage('web-app/bails-out.js'));
  t.equal(verdict, 'failure');
  t.equal(text('.report .bail-out'), 'Bail out! no database');
  t.equal(text('#verdict strong'), 'Need some work');
  t.equal(text('.file small'), 'bailed out');
});

test('the page counts and shows a thrown AssertionError', {timeout: 20000}, async t => {
  const {verdict, text, total, page} = await keepSettings(() =>
    openPage('web-app/assertion-error.js')
  );
  t.equal(verdict, 'failure');
  t.equal(text('#verdict strong'), 'Need some work');
  t.equal(total('failed'), '1');
  t.matchString(text('.report .failure'), /expected 1 to equal 2/);
  t.equal(text('.report .failure del'), '- 2\n');
  t.equal(text('.report .failure ins'), '+ 1\n');

  const isShown = selector => page.querySelector(selector).getClientRects().length > 0,
    press = name => page.querySelector(`[name='${name}']`).click();
  t.deepEqual(['.values', '.stack', 'li.passed'].map(isShown), [true, false, true]);
  ['showData', 'showStack', 'failureOnly'].forEach(press);
  t.deepEqual(['.values', '.stack', 'li.passed'].map(isShown), [false, true, false], 'switched');
});

test('the page shows what a test prints', {timeout: 20000}, async t => {
  for (const name of ['prints.js', 'prints.html']) {
    const {verdict, page} = await keepSettings(() => openPage('web-app/' + name));
    t.equal(verdict, 'success', name);
    await openFile(page);
    t.deepEqual(
      [...page.querySelectorAll('.report .name, .report .console')].map(node => node.textContent),
      ['log: at load', 'prints', 'before', 'warn: 1 of 2 {"a":1}', 'after'],
      name + ': in order, with the values filled in'
    );
  }
});

test('the page has two layouts, and picks a file by its address', {timeout: 20000}, t =>
  keepSettings(async () => {
    const files = ['web-app/prints.js', 'web-app/assertion-error.js'],
      {page, text, window} = await openPage(...files),
      choose = name => page.querySelector(`[name='layout'][value='${name}']`).click();
    t.deepEqual(
      [...page.querySelectorAll('.file')].map(node => node.open),
      [false, true],
      'a failed file opens by itself'
    );

    choose('side');
    t.equal(localStorage.getItem('tape6.layout'), 'side');
    t.equal(text('#detail h2'), dir + files[1], 'the failed file comes first');

    const picked = heard(window, 'hashchange');
    window.location.hash = dir + files[0];
    await picked;
    t.equal(text('#detail h2'), dir + files[0]);
    t.equal(page.querySelectorAll('[aria-current]').length, 1);

    choose('');
    t.equal(localStorage.getItem('tape6.layout'), null);
    t.ok(page.querySelector('.file').open, 'the picked file stays open');
    t.equal(page.querySelector('#detail').hidden, true);
  })
);

test('the theme changes the page alone', {timeout: 20000}, t =>
  keepSettings(async () => {
    const isDark = '(prefers-color-scheme: dark)',
      theme = matchMedia(isDark).matches ? 'light' : 'dark';
    localStorage.setItem('tape6.theme', theme);
    const {page, text} = await openPage('web-app/scheme.js');
    t.equal(page.documentElement.dataset.theme, theme, 'kept from the last time');
    await openFile(page);
    t.equal(
      text('.report .comment'),
      matchMedia(isDark).matches ? 'dark' : 'light',
      'a test sees the scheme of the system'
    );

    page.querySelector("[name='theme'][value='']").click();
    t.equal(page.documentElement.dataset.theme, undefined);
    t.equal(localStorage.getItem('tape6.theme'), null);
  })
);
