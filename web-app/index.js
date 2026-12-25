import {selectTimer} from '../src/utils/timer.js';
import {getReporter, setReporter, setConfiguredFlag} from '../src/test.js';
import defer from '../src/utils/defer.js';
import {isStopTest} from '../src/State.js';
import TapReporter from '../src/reporters/TapReporter.js';
import JSONLReporter from '../src/reporters/JSONLReporter.js';
import ProxyReporter from '../src/reporters/ProxyReporter.js';
import DomReporter from './DomReporter.js';
import DashReporter from './DashReporter.js';
import TestWorker from './TestWorker.js';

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
    j: 'useJsonL'
  },
  options = {};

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

window.addEventListener('DOMContentLoaded', () => {
  const tools = document.querySelector('.tape6 form.tools');
  if (tools) {
    const report = document.querySelector('.tape6 .report'),
      failedOnly = tools.querySelector('input[name="failed-only"]'),
      showData = tools.querySelector('input[name="show-data"]'),
      showStack = tools.querySelector('input[name="show-stack"]');
    failedOnly.checked = !!options.failureOnly;
    report.classList[options.failureOnly ? 'add' : 'remove']('failed-only');
    showData.checked = !!options.showData;
    report.classList[options.showData ? 'remove' : 'add']('hide-data');
    showStack.checked = !!options.showStack;
    report.classList[options.showStack ? 'remove' : 'add']('hide-stack');
    showStack.disabled = !options.showData;
    tools.onsubmit = () => false;
    tools.onclick = event => {
      if (event.target === failedOnly) {
        report.classList[event.target.checked ? 'add' : 'remove']('failed-only');
      } else if (event.target === showData) {
        report.classList[event.target.checked ? 'remove' : 'add']('hide-data');
        showStack.disabled = !event.target.checked;
      } else if (event.target === showStack) {
        report.classList[event.target.checked ? 'remove' : 'add']('hide-stack');
      }
    };
  }

  const dashReporter = new DashReporter(options),
    domReporter = new DomReporter({...options, root: document.querySelector('.tape6 .report')});

  let textReporter = null;
  if (options.showLog) {
    textReporter = options.useJsonL
      ? new JSONLReporter(options)
      : new TapReporter({...options, useJson: true, hasColors: !options.monochrome});
  }

  const reportTo = event => {
    if (textReporter) {
      try {
        textReporter.report(event);
      } catch (error) {
        if (!isStopTest(error)) throw error;
      }
    }
    try {
      dashReporter.report(event);
    } catch (error) {
      if (!isStopTest(error)) throw error;
    }
    try {
      domReporter.report(event);
    } catch (error) {
      if (!isStopTest(error)) throw error;
    }
  };

  setReporter(new ProxyReporter({...options, reportTo}));

  const donut = document.querySelector('tape6-donut');
  donut.show([{value: 0, className: 'nothing'}], {
    center: {x: 100, y: 100},
    innerRadius: 40,
    radius: 90,
    startAngle: Math.PI / 2,
    emptyClass: 'nothing'
  });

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
