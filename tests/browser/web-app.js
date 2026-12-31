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
    text = selector => iframe.contentDocument.querySelector(selector).textContent;
  return {verdict, text};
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
  const {verdict, text} = await openPage('web-app/bails-out.js');
  t.equal(verdict, 'failure');
  t.equal(text('.report .bail-out'), 'Bail out! no database');
  t.equal(text('.score .message'), 'Need some work');
});

test('the page counts and shows a thrown AssertionError', {timeout: 20000}, async t => {
  const {verdict, text} = await openPage('web-app/assertion-error.js');
  t.equal(verdict, 'failure');
  t.equal(text('.score .message'), 'Need some work');
  t.equal(text('.legend-failure .value'), '1');
  t.matchString(text('.report .assert.failed'), /expected 1 to equal 2/);
});
