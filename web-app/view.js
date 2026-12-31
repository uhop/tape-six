import {formatNumber, formatTime} from '../src/utils/formatters.js';
import {h} from './dom.js';
import Report from './report.js';

const plural = (n, word) => formatNumber(n) + ' ' + word + (n === 1 ? '' : 's');

const describe = ({state, counts}) => {
  switch (state) {
    case 'passed':
      return plural(counts.tests, 'test');
    case 'failed':
      return counts.failed
        ? plural(counts.failed, 'failure') + ' in ' + plural(counts.tests, 'test')
        : 'bailed out';
  }
  return state;
};

const split = name => {
  const at = name.lastIndexOf('/') + 1;
  return [name.slice(0, at) || './', name.slice(at)];
};

const donutOptions = {
  center: {x: 70, y: 70},
  innerRadius: 28,
  radius: 63,
  startAngle: Math.PI / 2,
  emptyClass: 'nothing'
};

/** The page: draws the record, and shows the reports that the person opens. */
export class View {
  constructor(layout) {
    this.layout = layout; // 'side' or ''
    this.results = null;
    this.opened = new Set(); // names of files, in one column
    this.closed = new Set(); // names of folders
    this.rows = new Map(); // by the name of a file
    this.reports = new Map(); // those on the page, by the name of a file
    this.detailed = null; // the file shown beside the list
    this.loose = null; // the report of what no file holds

    this.verdict = document.querySelector('#verdict .text');
    this.verdictTitle = this.verdict.querySelector('strong');
    this.verdictText = this.verdict.querySelector('span');
    this.totals = Object.fromEntries(
      [...document.querySelectorAll('#verdict dd')].map(node => [node.dataset.total, node])
    );
    this.panes = document.querySelector('#panes');
    this.list = document.querySelector('#list');
    this.detail = document.querySelector('#detail');
    this.spinner = document.querySelector('tape6-spinner');
    this.donut = document.querySelector('tape6-donut');
    this.donut.show([{value: 0, className: 'nothing'}], donutOptions);
    // beside the donut's <svg>, which show() clears: a new node would restart its animation
    this.ring = h('div', {class: 'ring'});
    this.donut.append(this.ring);

    // a <details> toggles without bubbling
    this.list.addEventListener('toggle', this, true);
    window.addEventListener('hashchange', this);
  }
  handleEvent(event) {
    switch (event.type) {
      case 'toggle':
        this.#toggle(event.target);
        break;
      case 'hashchange':
        this.#pick();
        break;
    }
  }
  // the file that the address names
  get picked() {
    try {
      const name = decodeURIComponent(window.location.hash.slice(1));
      return this.results.files.get(name);
    } catch {
      return undefined;
    }
  }
  setLayout(layout) {
    this.layout = layout;
    if (this.results) this.draw(this.results);
  }

  draw(results) {
    this.results = results;
    this.rows.clear();
    this.reports.clear();
    const folders = new Map();
    for (const file of results.files.values()) {
      const [folder] = split(file.name);
      if (folders.has(folder)) folders.get(folder).push(file);
      else folders.set(folder, [file]);
    }
    this.list.replaceChildren(
      ...[...folders].map(([folder, files]) =>
        h(
          'details',
          {class: 'folder', 'data-folder': folder, open: !this.closed.has(folder)},
          h(
            'summary',
            null,
            h('b', null, folder),
            ' ',
            h('small', null, plural(files.length, 'file'))
          ),
          files.map(file => this.#drawRow(file))
        )
      )
    );
    this.panes.className = this.layout;
    this.detail.hidden = !this.layout;
    this.#pick();
  }
  add(event, file) {
    if (!file) {
      if (!this.loose) {
        this.loose = new Report([]);
        this.panes.after(
          h('section', {id: 'loose'}, h('h2', null, 'Outside any file'), this.loose.node)
        );
      }
      this.loose.add(event);
      return;
    }
    this.reports.get(file.name)?.add(event);
    if (event.type !== 'test' && event.type !== 'end') return;
    this.#updateRow(file);
    if (file.state === 'failed') this.#showFailed(file);
  }
  update({counts, files, ended, time, isRunning, isBailedOut}) {
    const {asserts, failed, skipped, todo} = counts;
    this.donut.show([
      {value: asserts - skipped - failed, className: 'success'},
      // a bail-out scores nothing, and an empty donut is green
      {value: failed || (isBailedOut ? 1 : 0), className: 'failure'},
      {value: skipped, className: 'skipped'},
      {value: todo, className: 'todo'}
    ]);
    this.ring.classList.toggle('running', isRunning);
    this.spinner[isRunning ? 'show' : 'hide']();

    const failures = plural(failed, 'assert') + ' failed';
    let state = 'success',
      title = 'All good!',
      text = '100% passed';
    if (failed || isBailedOut) {
      state = 'failure';
      title = 'Need some work';
      text = failed ? failures : 'Bailed out';
    }
    if (isRunning) {
      // no verdict before the end, but a failure shows at once
      if (state === 'success') state = 'running';
      title = 'Running tests…';
      text = formatNumber(ended) + ' of ' + plural(files.size, 'file');
      if (failed) text += ', ' + failures;
    }
    this.verdict.className = 'text ' + state;
    this.verdictTitle.textContent = title;
    this.verdictText.textContent = text;

    const totals = {
      files: formatNumber(ended),
      tests: formatNumber(counts.tests),
      asserts: formatNumber(asserts),
      failed: formatNumber(failed),
      skipped: formatNumber(skipped),
      todo: formatNumber(todo),
      time: isRunning || time === null ? '' : formatTime(time)
    };
    for (const name in totals) this.totals[name].textContent = totals[name];

    // the files that a stopped run left out
    if (!isRunning) for (const file of files.values()) this.#updateRow(file);
  }

  #drawRow(file) {
    const [, name] = split(file.name),
      line = [h('span', {class: 'name'}, name), ' ', h('small'), ' ', h('small', {class: 'time'})],
      row = this.layout
        ? h('a', {href: '#' + encodeURI(file.name)}, line)
        : h('details', {'data-file': file.name}, h('summary', null, line));
    this.rows.set(file.name, row);
    this.#updateRow(file);
    if (!this.layout && this.opened.has(file.name)) this.#open(file);
    return row;
  }
  #updateRow(file) {
    const row = this.rows.get(file.name),
      [count, time] = row.querySelectorAll('small');
    row.className = 'file ' + file.state;
    count.textContent = describe(file);
    time.textContent = file.time === null ? '' : formatTime(file.time);
    if (this.detailed === file) this.detail.querySelector('p').textContent = this.#summary(file);
  }
  #summary(file) {
    return describe(file) + (file.time === null ? '' : ', ' + formatTime(file.time));
  }
  #report(file) {
    const report = new Report(file.events);
    this.reports.set(file.name, report);
    return report.node;
  }

  // in one column

  #open(file) {
    this.opened.add(file.name);
    if (this.reports.has(file.name)) return;
    const row = this.rows.get(file.name);
    row.append(this.#report(file));
    row.open = true;
  }
  #toggle(node) {
    const {folder} = node.dataset;
    if (folder) {
      if (node.open) this.closed.delete(folder);
      else this.closed.add(folder);
      return;
    }
    const file = this.results.files.get(node.dataset.file);
    if (node.open) {
      this.#open(file);
      return;
    }
    this.opened.delete(file.name);
    this.reports.get(file.name)?.node.remove();
    this.reports.delete(file.name);
  }

  // side by side

  #showDetail(file) {
    if (this.detailed) this.rows.get(this.detailed.name)?.removeAttribute('aria-current');
    this.detailed = file;
    this.reports.clear();
    if (!file) {
      this.detail.replaceChildren(h('p', null, 'Pick a file to see its report.'));
      return;
    }
    this.rows.get(file.name).setAttribute('aria-current', 'true');
    this.detail.replaceChildren(
      h('h2', null, file.name),
      h('p', null, this.#summary(file)),
      this.#report(file)
    );
  }

  // in both

  #showFailed(file) {
    if (!this.layout) this.#open(file);
    else if (!this.detailed) this.#showDetail(file);
  }
  #pick() {
    const file = this.picked;
    if (this.layout) {
      const files = [...this.results.files.values()];
      this.#showDetail(file || files.find(file => file.state === 'failed') || null);
      return;
    }
    this.detailed = null;
    if (!file) return;
    this.#open(file);
    this.rows.get(file.name).scrollIntoView({block: 'nearest'});
  }
}

export default View;
