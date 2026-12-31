import {setConfiguredFlag} from '../src/test.js';
import defer from '../src/utils/defer.js';
import {isStopTest} from '../src/State.js';
import TapReporter from '../src/reporters/TapReporter.js';
import JSONLReporter from '../src/reporters/JSONLReporter.js';
import {readAddress, readHash, withFiles, withSide, withSwitch, withView} from './address.js';
import {h} from './dom.js';
import {describeBrowser} from './environment.js';
import Results from '../src/utils/results.js';
import {runHere} from './run-here.js';
import {runThere} from './run-there.js';
import Table from './table.js';
import View from './view.js';

setConfiguredFlag(true); // we are running the show

const themeKey = 'tape6.theme',
  layoutKey = 'tape6.layout',
  switchNames = ['failureOnly', 'showData', 'showStack'];

const keep = (key, value) =>
  value ? localStorage.setItem(key, value) : localStorage.removeItem(key);

const read = () => readAddress(window.location.search);

let shownSearch = window.location.search;

const changeAddress = (query, {hash = window.location.hash, isNew = false} = {}) => {
  const address = (query || window.location.pathname) + hash;
  if (isNew) window.history.pushState(null, '', address);
  else window.history.replaceState(null, '', address);
  shownSearch = window.location.search;
};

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

  let hasTable = false,
    canStore = false,
    stored = []; // of the last run: a promise for each file

  const store = async ({name: file, state, counts, time, events}, side) => {
    const {id, ...environment} = side.environment,
      {code} = side,
      address = '/--results/' + id + '/' + encodeURIComponent(file),
      response = await fetch(address, {
        method: 'PUT',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({...environment, state, counts, time, code, events})
      });
    if (response.ok) return;
    const {error} = await response.json();
    throw new Error('The result of ' + file + ' was not kept. ' + error.message);
  };

  const view = new View(controls.layout.value),
    table = new Table(),
    // each place to run has files and results of its own
    makeSide = (run, noFiles, environment) => ({
      run,
      environment,
      code: '', // of the project, at the start of the last run
      results: new Results(view, file => canStore && stored.push(store(file, side))),
      files: [],
      groups: {},
      problem: noFiles
    }),
    sides = {
      browser: makeSide(
        runHere,
        'No tests were specified for a browser!',
        describeBrowser(window.navigator)
      ),
      server: makeSide(runThere, 'This server does not run tests.', null)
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
    stopping = null, // of the run
    project = 'tape6';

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
    stored = [];
    try {
      // before the first file loads: an edit during the run must not pass for tested code
      if (canStore) ({code: side.code} = await ask('/--code'));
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
    const failed = (await Promise.allSettled(stored)).find(({reason}) => reason);
    if (failed) view.setProblem(failed.reason.message);
    if (stored.length) showView();
    await window.__tape6_reportResults?.(hasFailed ? 'failure' : 'success');
  };

  let tableQuestion = 0;
  const drawTable = async () => {
    const {q, options} = read(),
      {search} = window.location,
      isFailureOnly = options.failureOnly,
      number = ++tableQuestion;
    let answer, lists, problem;
    try {
      [answer, ...lists] = await Promise.all([
        ask('/--results'),
        ...(q.length ? ['', '?on=server'] : []).map(on =>
          // an entry can be wrong for one of the two
          ask('/--patterns' + withFiles(on, q)).catch(() => [])
        )
      ]);
    } catch (error) {
      problem = error.message;
    }
    // a later request has its own answer
    if (number !== tableQuestion || read().view !== 'results') return;
    if (problem) {
      table.about.textContent = problem;
      return;
    }
    table.draw(answer, {
      files: [...sides.browser.files, ...sides.server.files],
      selected: q.length ? new Set(lists.flat()) : null,
      failureOnly: isFailureOnly,
      links: [
        h(
          'a',
          {href: withSwitch(search, 'failureOnly', !isFailureOnly)},
          isFailureOnly ? 'Show every file' : 'Show only files that failed somewhere'
        ),
        ...(q.length ? [h('a', {href: withFiles(search, [])}, 'Show every row')] : [])
      ]
    });
    pickResult();
  };
  const pickResult = () => table.pick(readHash(window.location.hash));

  const showView = () => {
    const isTable = hasTable && read().view === 'results',
      {search} = window.location,
      [tests, results] = document.querySelectorAll('nav a');
    document.querySelector('main').hidden = isTable;
    document.querySelector('#results').hidden = !isTable;
    tests.href = withView(search, '') || '?';
    results.href = withView(search, 'results');
    for (const link of [tests, results]) link.removeAttribute('aria-current');
    (isTable ? results : tests).setAttribute('aria-current', 'page');
    document.title = project + ': ' + (isTable ? 'results' : 'tests') + ' - tape6';
    if (isTable) drawTable();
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
      case 'forget':
        fetch('/--results/' + button.value, {method: 'DELETE'}).then(showView);
        break;
      case 'close':
        changeAddress(window.location.search, {hash: ''});
        pickResult();
        break;
    }
  });
  // a link to another state of the page doesn't load it again
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="?"]');
    if (!link || link.target || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    changeAddress(link.getAttribute('href'), {hash: '', isNew: true});
    showState();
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
  const showState = () => {
    applySwitches();
    if (!stopping && side !== sides[read().on]) showSide();
    else select();
    showView();
  };
  window.addEventListener('popstate', () => {
    // a picked file changes the hash alone
    if (window.location.search === shownSearch) return;
    shownSearch = window.location.search;
    showState();
  });
  window.addEventListener('hashchange', () => {
    if (read().view === 'results') pickResult();
  });

  view.getLinks = name => [
    hasTable &&
      h('a', {href: withFiles('?view=results', [name])}, 'Compare in other browsers and runtimes'),
    h(
      'a',
      {href: withFiles(withSide('', read().on), [name]), target: '_blank'},
      'Open this file alone'
    ),
    // its results go to the console of the browser
    read().on !== 'server' &&
      /\.html?$/i.test(name) &&
      h(
        'a',
        {href: '/' + name.split('/').map(encodeURIComponent).join('/'), target: '_blank'},
        'Open the page'
      )
  ];

  fetch(new URL('../package.json', import.meta.url))
    .then(response => response.json())
    .then(({version}) => (document.querySelector('footer').textContent = 'tape6 ' + version));

  applySwitches();
  view.draw(side.results);

  defer(async () => {
    try {
      const {browser, server, ...answer} = await ask('/--files');
      ({project, canStore: hasTable} = answer);
      // a page in a frame, as in a test of the page, leaves the results alone
      canStore = hasTable && window === window.top;
      document.querySelector('h1').textContent = project;
      document.querySelector('nav').hidden = !hasTable;
      if (server) {
        sides.server.problem = 'No tests were specified for the server!';
        view.side.hidden = false;
        view.side.querySelector('[value="server"] + span').textContent =
          server.environment.name + ' ' + server.environment.version + ' on the server';
      }
      Object.assign(sides.browser, browser);
      Object.assign(sides.server, server);
    } catch (error) {
      // an address with files of its own runs all the same
      side.problem = error.message;
    }
    await showSide();
    showView();
    if (!selected.length) {
      await window.__tape6_reportResults?.('failure');
      return;
    }
    const {on, view: shown} = read();
    // a link must not start a program on this machine by itself
    if (on === 'browser' && !shown) run(selected);
  });
});
