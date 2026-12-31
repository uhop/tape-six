import {formatTime} from '../src/utils/formatters.js';
import {h} from './dom.js';
import Report from './report.js';
import {plural} from './text.js';

const formatDate = date =>
  new Date(date).toLocaleString([], {dateStyle: 'medium', timeStyle: 'short'});

const describe = ({state, counts, time}) =>
  (state === 'failed'
    ? plural(counts.failed, 'failure') + ' in ' + plural(counts.tests, 'test')
    : plural(counts.tests, 'test')) + (time === null ? '' : ', ' + formatTime(time));

// environments, each with its results by file, the most used first
const group = results => {
  const environments = new Map();
  for (const result of results) {
    let environment = environments.get(result.environment);
    if (!environment) {
      environment = {id: result.environment, latest: result, files: new Map()};
      environments.set(result.environment, environment);
    }
    environment.files.set(result.file, result);
    if (result.date > environment.latest.date) environment.latest = result;
  }
  return [...environments.values()].sort(
    (a, b) => b.files.size - a.files.size || (a.id < b.id ? -1 : 1)
  );
};

/** The latest result of each test file in each browser and runtime. */
export class Table {
  constructor() {
    this.about = document.querySelector('#results .about');
    this.table = document.querySelector('#results table');
    this.environments = [];
    this.rows = new Map(); // by file
    this.opened = null; // the row of a picked result's report
    this.question = 0;
  }
  /**
   * Draws the results. `files` are those of the project; `selected` those of the address, or `null`
   * for every file; `links` are shown beside the description.
   */
  draw({code, results}, {files, selected, failureOnly, links}) {
    this.environments = group(results);
    this.rows.clear();
    this.opened = null;
    const reach = file => this.environments.filter(({files}) => files.has(file)).length,
      names = [...new Set([...files, ...results.map(({file}) => file)])]
        .filter(file => !selected || selected.has(file))
        .filter(
          file =>
            !failureOnly || this.environments.some(({files}) => files.get(file)?.state === 'failed')
        )
        .map(file => [file, reach(file)])
        .sort(([a, m], [b, n]) => n - m || (a < b ? -1 : 1))
        .map(([file]) => file),
      hasOld = results.some(result => result.code !== code);
    if (!results.length) {
      this.about.replaceChildren(
        'No results yet. Run tests here, or open this page in another browser and run them there.'
      );
      this.table.replaceChildren();
      return;
    }
    this.about.replaceChildren(
      'The latest result of each test file, in each browser and runtime. ',
      ...links.flatMap(link => [link, ' ']),
      hasOld
        ? h('span', {class: 'old'}, 'Faded results are of other code than the project has now.')
        : ''
    );
    this.table.replaceChildren(
      h('thead', null, h('tr', null, h('th', null, 'Test file'), this.environments.map(drawHead))),
      h(
        'tbody',
        null,
        names.map(file => {
          const row = h(
            'tr',
            null,
            h('th', {scope: 'row'}, file),
            this.environments.map(environment => drawCell(environment, file, code))
          );
          this.rows.set(file, row);
          return row;
        })
      )
    );
  }
  /** Opens the result that `ENVIRONMENT/FILE` names, under its row. */
  async pick(name) {
    const number = ++this.question,
      slash = name.indexOf('/'),
      environment = this.environments.find(({id}) => id === name.slice(0, slash)),
      file = name.slice(slash + 1),
      result = environment?.files.get(file),
      row = this.rows.get(file);
    this.opened?.remove();
    this.opened = null;
    this.table.querySelector('[aria-current]')?.removeAttribute('aria-current');
    if (!result || !row) return;
    const response = await fetch('/--results/' + environment.id + '/' + encodeURIComponent(file)),
      events = response.ok ? await response.json() : [];
    // another one was picked meanwhile
    if (number !== this.question) return;
    row.cells[1 + this.environments.indexOf(environment)].setAttribute('aria-current', 'true');
    const {name: browser, version, system, host, date} = result;
    this.opened = h(
      'tr',
      {class: 'stored'},
      h(
        'td',
        {colspan: this.environments.length + 1},
        h(
          'p',
          null,
          h('b', null, `${browser} ${version} on ${system}` + (host ? ', ' + host : '')),
          `, ${formatDate(date)}: ${describe(result)}. `,
          h('button', {name: 'close'}, 'Close')
        ),
        new Report(events).node
      )
    );
    row.after(this.opened);
    row.scrollIntoView({block: 'nearest'});
  }
}

const drawHead = ({id, latest: {name, version, system, arch, host, about, date}}) =>
  h(
    'th',
    {scope: 'col'},
    h('b', null, name),
    ' ' + version,
    h('br'),
    h('small', null, system + (arch ? ', ' + arch : '')),
    host && [h('br'), h('small', null, host)],
    h('br'),
    h('small', null, formatDate(date)),
    about && h('details', null, h('summary', null, 'Computer'), h('p', null, about)),
    ' ',
    h(
      'button',
      {name: 'forget', value: id, title: `Forget the results of ${name} on ${host || system}`},
      'Forget'
    )
  );

const drawCell = ({id, files}, file, code) => {
  const result = files.get(file);
  if (!result) return h('td', {class: 'none', title: 'No result'}, '·');
  const {state, counts, date} = result,
    isOld = result.code !== code;
  return h(
    'td',
    {class: state + (isOld ? ' old' : '')},
    h(
      'a',
      {
        href: '#' + id + '/' + encodeURI(file),
        title: describe(result) + ', ' + formatDate(date) + (isOld ? ', of other code' : '')
      },
      state === 'failed' ? '✗ ' + plural(counts.failed, 'failure') : '✓ ' + counts.tests
    )
  );
};

export default Table;
