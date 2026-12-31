import {setConfiguredFlag} from '../src/test.js';
import defer from '../src/utils/defer.js';
import {isStopTest} from '../src/State.js';
import TapReporter from '../src/reporters/TapReporter.js';
import JSONLReporter from '../src/reporters/JSONLReporter.js';
import {readAddress, withFiles, withSide, withSwitch} from './address.js';
import Results from './results.js';
import {runHere} from './run-here.js';
import {runThere} from './run-there.js';
import View from './view.js';

setConfiguredFlag(true); // we are running the show

const themeKey = 'tape6.theme',
  layoutKey = 'tape6.layout',
  switchNames = ['failureOnly', 'showData', 'showStack'];

const keep = (key, value) =>
  value ? localStorage.setItem(key, value) : localStorage.removeItem(key);

const read = () => readAddress(window.location.search);

const changeAddress = query =>
  window.history.replaceState(null, '', (query || window.location.pathname) + window.location.hash);

// a wrong list of files is answered with a message
const ask = async url => {
  let response;
  try {
    response = await fetch(url);
  } catch {
    throw new Error('The server does not answer. Start it again, and refresh the page.');
  }
  if (response.ok) return response.json();
  throw new Error(
    response.status === 400
      ? (await response.json()).error.message
      : 'The server answered ' + url + ' with ' + response.status + '.'
  );
};

const getTextReporter = options => {
  if (!options.showLog) return null;
  return options.useJsonL
    ? new JSONLReporter(options)
    : new TapReporter({...options, useJson: true, hasColors: !options.monochrome});
};

const reportAsText = (reporter, event) => {
  // the browser's console has what the tests print already
  if (event.type === 'console') return;
  try {
    reporter.report(event);
  } catch (error) {
    if (!isStopTest(error)) throw error;
  }
};

window.addEventListener('DOMContentLoaded', () => {
  const {theme} = document.querySelector('#theme').elements,
    controls = document.querySelector('#tests').elements;
  theme.value = localStorage.getItem(themeKey) || '';
  controls.layout.value = localStorage.getItem(layoutKey) || '';

  const view = new View(controls.layout.value),
    // each place to run has files and results of its own
    makeSide = (run, noFiles) => ({
      run,
      results: new Results(view),
      files: [],
      groups: {},
      problem: noFiles
    }),
    sides = {
      browser: makeSide(runHere, 'No tests were specified for a browser!'),
      server: makeSide(runThere, 'This server does not run tests.')
    };

  // a class, since a style sheet can read a checkbox only where :has() is known
  const applySwitches = () => {
    const {options} = read();
    for (const name of switchNames) {
      controls[name].checked = options[name];
      document.body.classList.toggle(name, options[name]);
    }
  };

  let side = sides.browser,
    selected = [], // the files that the address comes to
    question = 0,
    stopping = null; // of the run

  const select = async () => {
    const {q, on} = read(),
      number = ++question;
    let files = [],
      problem = '';
    try {
      files = q.length ? await ask('/--patterns' + withFiles(withSide('', on), q)) : side.files;
      if (!files.length) {
        problem = q.length ? 'No test files match: ' + q.join(' ') : side.problem;
      }
    } catch (error) {
      problem = error.message;
    }
    // a later change of the address has its own answer
    if (number !== question) return;
    selected = files;
    side.results.add(files);
    view.select(q, files.length);
    view.setProblem(problem);
  };

  const showSide = () => {
    const {on} = read();
    controls.on.value = on;
    side = sides[on];
    selected = [];
    side.results.add(side.files);
    view.showGroups(side.groups);
    view.draw(side.results);
    return select();
  };

  const run = async files => {
    if (stopping || !files.length) return;
    stopping = new AbortController();
    const {options, parallel} = read(),
      {results} = side,
      textReporter = getTextReporter(options);
    let hasFailed = true;
    view.setProblem('');
    results.start(files);
    try {
      hasFailed = await side.run(files, {
        options,
        parallel,
        signal: stopping.signal,
        onEvent: event => {
          if (textReporter) reportAsText(textReporter, event);
          results.report(event);
        }
      });
    } catch (error) {
      // no file has started
      results.report({type: 'end', test: 0, name: ''});
      view.setProblem(error.message);
    }
    stopping = null;
    await window.__tape6_reportResults?.(hasFailed ? 'failure' : 'success');
  };

  document.addEventListener('submit', event => {
    event.preventDefault();
    const button = event.submitter;
    switch (button?.name) {
      case 'run':
        run(selected);
        break;
      case 'failed':
        run(side.results.select('failed'));
        break;
      case 'one':
        run([button.value]);
        break;
      case 'stop':
        stopping.abort();
        view.setStopping();
        break;
      case 'clear':
        changeAddress(withFiles(window.location.search, []));
        select();
        break;
    }
  });

  document.addEventListener('change', ({target}) => {
    const {name, value, checked} = target,
      {search} = window.location;
    switch (name) {
      case 'theme':
        keep(themeKey, value);
        if (value) document.documentElement.dataset.theme = value;
        else delete document.documentElement.dataset.theme;
        break;
      case 'layout':
        keep(layoutKey, value);
        view.setLayout(value);
        break;
      case 'on':
        changeAddress(withSide(search, value));
        showSide();
        break;
      case 'q': {
        const others = read().q.filter(entry => entry !== value);
        changeAddress(withFiles(search, checked ? [...others, value] : others));
        select();
        break;
      }
      case 'failureOnly':
      case 'showData':
      case 'showStack':
        changeAddress(withSwitch(search, name, checked));
        applySwitches();
        break;
    }
  });
  document
    .querySelector('[type="search"]')
    .addEventListener('input', ({target}) => view.find(target.value));
  window.addEventListener('popstate', () => {
    applySwitches();
    if (!stopping && side !== sides[read().on]) showSide();
    else select();
  });

  fetch(new URL('../package.json', import.meta.url))
    .then(response => response.json())
    .then(({version}) => (document.querySelector('footer').textContent = 'tape6 ' + version));

  applySwitches();
  view.draw(side.results);

  defer(async () => {
    try {
      const {project, browser, server} = await ask('/--files');
      document.querySelector('h1').textContent = project;
      document.title = project + ': tests - tape6';
      if (server) {
        sides.server.problem = 'No tests were specified for the server!';
        view.side.hidden = false;
        view.side.querySelector('[value="server"] + span').textContent =
          server.runtime + ' ' + server.version + ' on the server';
      }
      Object.assign(sides.browser, browser);
      Object.assign(sides.server, server);
    } catch (error) {
      // an address with files of its own runs all the same
      side.problem = error.message;
    }
    await showSide();
    if (!selected.length) {
      await window.__tape6_reportResults?.('failure');
      return;
    }
    const {on, view: shown} = read();
    // a link must not start a program on this machine by itself
    if (on === 'browser' && shown !== 'files') run(selected);
  });
});
