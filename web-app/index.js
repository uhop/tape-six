import {selectTimer} from '../src/utils/timer.js';
import {getReporter, setReporter, setConfiguredFlag} from '../src/test.js';
import defer from '../src/utils/defer.js';
import {isStopTest} from '../src/State.js';
import TapReporter from '../src/reporters/TapReporter.js';
import JSONLReporter from '../src/reporters/JSONLReporter.js';
import ProxyReporter from '../src/reporters/ProxyReporter.js';
import Results from './results.js';
import TestWorker from './TestWorker.js';
import View from './view.js';

setConfiguredFlag(true); // we are running the show

const optionNames = {
    f: 'failureOnly',
    t: 'showTime',
    b: 'showBanner',
    d: 'showData',
    o: 'failOnce',
    s: 'showStack',
    l: 'showLog',
    n: 'showAssertNumber',
    m: 'monochrome',
    j: 'useJsonL',
    c: 'noConsoleCapture',
    h: 'hideStreams'
  },
  options = {showData: true};

let flags = '',
  parallel = 1,
  patterns = [];

if (window.location.search) {
  const searchParams = new URLSearchParams(window.location.search.substring(1));
  flags = searchParams.getAll('flags').join('') || '';
  parallel = searchParams.get('par') || '';
  if (parallel && !isNaN(parallel)) {
    parallel = +parallel;
    parallel = Math.min(100, Math.max(1, parallel));
  } else {
    parallel = 1;
  }
  patterns = searchParams.getAll('q');
}

for (let i = 0; i < flags.length; ++i) {
  const option = flags[i].toLowerCase(),
    name = optionNames[option];
  if (typeof name == 'string') options[name] = option !== flags[i];
}
options.flags = flags;

const themeKey = 'tape6.theme',
  layoutKey = 'tape6.layout';

// a class, since a style sheet can read a checkbox only where :has() is known
const applySwitch = ({name, checked}) => document.body.classList.toggle(name, checked);

const keep = (key, value) =>
  value ? localStorage.setItem(key, value) : localStorage.removeItem(key);

window.addEventListener('DOMContentLoaded', () => {
  const {theme} = document.querySelector('#theme').elements,
    controls = document.querySelector('#controls').elements;
  theme.value = localStorage.getItem(themeKey) || '';
  controls.layout.value = localStorage.getItem(layoutKey) || '';
  for (const name of ['failureOnly', 'showData', 'showStack']) {
    controls[name].checked = options[name];
    applySwitch(controls[name]);
  }

  const view = new View(controls.layout.value),
    results = new Results(view);

  document.addEventListener('change', ({target}) => {
    const {name, value} = target;
    switch (name) {
      case 'failureOnly':
      case 'showData':
      case 'showStack':
        applySwitch(target);
        break;
      case 'theme':
        keep(themeKey, value);
        if (value) document.documentElement.dataset.theme = value;
        else delete document.documentElement.dataset.theme;
        break;
      case 'layout':
        keep(layoutKey, value);
        view.setLayout(value);
        break;
    }
  });
  document.addEventListener('submit', event => event.preventDefault());

  fetch(new URL('../package.json', import.meta.url))
    .then(response => response.json())
    .then(({version}) => (document.querySelector('footer').textContent = 'tape6 ' + version));

  let textReporter = null;
  if (options.showLog) {
    textReporter = options.useJsonL
      ? new JSONLReporter(options)
      : new TapReporter({...options, useJson: true, hasColors: !options.monochrome});
  }

  const reportTo = event => {
    // the browser's console has what the tests print already
    if (textReporter && event.type !== 'console') {
      try {
        textReporter.report(event);
      } catch (error) {
        if (!isStopTest(error)) throw error;
      }
    }
    results.report(event);
  };

  setReporter(new ProxyReporter({...options, reportTo}));

  defer(async () => {
    await selectTimer();

    const query = patterns.map(pattern => 'q=' + encodeURIComponent(pattern)).join('&'),
      response = await fetch(query ? '/--patterns?' + query : '/--tests'),
      isJson = response.ok || response.status === 400,
      answer = isJson ? await response.json() : null,
      files = response.ok ? answer : [];

    if (!files.length) {
      if (typeof window.__tape6_reportResults == 'function') {
        await window.__tape6_reportResults('failure');
      }
      alert(
        answer?.error?.message ||
          (query
            ? 'No test files match: ' + patterns.join(' ')
            : 'No tests were specified for a browser!')
      );
      return;
    }

    const importmap = await fetch('/--importmap').then(response =>
      response.ok ? response.json() : null
    );
    if (importmap) options.importmap = importmap;

    results.expect(files);

    const reporter = getReporter(),
      worker = new TestWorker(reporter, parallel, options);

    reporter.report({
      type: 'test',
      test: 0,
      name: ''
    });

    await new Promise(resolve => {
      worker.done = () => resolve();
      worker.execute(files);
    });

    // stopRequested is only ever raised by a failure or a bail-out: reporting a
    // green run here would mean the failing event never reached the reporter
    const runHasFailed = worker.stopRequested || reporter.state?.failed > 0;

    reporter.report({
      type: 'end',
      test: 0,
      name: '',
      fail: runHasFailed
    });

    if (typeof window.__tape6_reportResults == 'function') {
      await window.__tape6_reportResults(runHasFailed ? 'failure' : 'success');
    }
  });
});
