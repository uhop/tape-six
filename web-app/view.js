import {formatNumber, formatTime} from '../src/utils/formatters.js';
import {readHash} from './address.js';
import {h} from './dom.js';
import Report from './report.js';
import {plural} from './text.js';

const describe = ({state, counts}) => {
  switch (state) {
    case 'passed':
      return plural(counts.tests, 'test');
    case 'failed':
      return counts.failed
        ? plural(counts.failed, 'failure') + ' in ' + plural(counts.tests, 'test')
        : 'bailed out';
    case 'idle':
      return '';
  }
  return state;
};

const split = name => {
  const at = name.lastIndexOf('/') + 1;
  return [name.slice(0, at) || './', name.slice(at)];
};

const describeFolder = (total, failed) =>
  plural(total, 'file') + (failed ? ', ' + formatNumber(failed) + ' failed' : '');

const drawTick = (entry, label) =>
  h('input', {type: 'checkbox', name: 'q', value: entry, 'aria-label': 'Select ' + label});

const getVerdict = ({counts, states, files, replaced, reported, isRunning, isBailedOut}) => {
  const hasFailed = counts.failed > 0 || isBailedOut,
    failures = plural(counts.failed, 'assert') + ' failed';
  if (isRunning) {
    // no verdict before the end, but a failure shows at once
    const progress = formatNumber(reported) + ' of ' + plural(replaced.size, 'file');
    return [
      hasFailed ? 'failure' : 'running',
      'Running tests…',
      counts.failed ? progress + ', ' + failures : progress
    ];
  }
  if (hasFailed) return ['failure', 'Need some work', counts.failed ? failures : 'Bailed out'];
  if (states.stopped) {
    return ['nothing', 'Stopped', plural(states.passed, 'file') + ' passed before that'];
  }
  if (states.passed) return ['success', 'All good!', '100% passed'];
  return ['nothing', 'Nothing has run', files.size ? 'Select files, or run them all' : 'No files'];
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
    this.detailed = ''; // the name of the file shown beside the list
    this.selected = []; // the entries of the address, a list of files
    this.text = ''; // the part of a name to find
    this.known = {}; // the groups, each with its files
    this.count = 0; // of the selected files
    this.isStopping = false;
    this.loose = null; // the report of what no file holds
    this.getLinks = () => []; // beside a file's report, by its name

    this.verdict = document.querySelector('#verdict .text');
    this.verdictTitle = this.verdict.querySelector('strong');
    this.verdictText = this.verdict.querySelector('span');
    this.totals = Object.fromEntries(
      [...document.querySelectorAll('#verdict dd')].map(node => [node.dataset.total, node])
    );
    this.panes = document.querySelector('#panes');
    // looked up once: the form's own list holds the controls of every file
    const {run, failed, stop, clear} = document.querySelector('#tests').elements;
    this.buttons = {run, failed, stop, clear};
    this.side = document.querySelector('#side');
    this.groups = document.querySelector('#groups');
    this.problem = document.querySelector('#problem');
    this.nothing = document.querySelector('#nothing');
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
    return this.results.files.get(readHash(window.location.hash));
  }
  setLayout(layout) {
    this.layout = layout;
    if (this.results) this.draw(this.results);
  }

  draw(results) {
    if (this.results !== results) this.#dropLoose();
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
            drawTick(folder === './' ? '.' : folder.slice(0, -1), folder),
            h('b', null, folder),
            ' ',
            h(
              'small',
              null,
              describeFolder(files.length, files.filter(file => file.state === 'failed').length)
            )
          ),
          files.map(file => this.#drawRow(file))
        )
      )
    );
    this.panes.className = this.layout;
    this.detail.hidden = !this.layout;
    this.#tick();
    this.find(this.text);
    this.#pick();
    this.update(results);
  }
  replace(file) {
    this.#updateRow(file);
    const report = this.reports.get(file.name);
    if (report) report.node.replaceWith(this.#report(file));
  }
  /** Shows the groups that a list of files can name. */
  showGroups(groups) {
    this.known = groups;
  }
  setProblem(text) {
    this.problem.textContent = text;
    this.problem.hidden = !text;
  }
  /** Shows what the address selects: its entries, and the number of files they come to. */
  select(entries, count) {
    this.selected = entries;
    this.count = count;
    this.#tick();
    this.#updateButtons();
  }
  /** Leaves in the list the files whose names have this text. */
  find(text) {
    this.text = text;
    const wanted = text.trim().toLowerCase();
    let isEmpty = true;
    for (const folder of this.list.children) {
      let isFolderEmpty = true;
      for (const row of folder.querySelectorAll('.file')) {
        row.hidden = !row.dataset.file.toLowerCase().includes(wanted);
        isFolderEmpty &&= row.hidden;
      }
      folder.hidden = isFolderEmpty;
      isEmpty &&= isFolderEmpty;
    }
    this.nothing.hidden = !isEmpty;
  }
  setStopping() {
    this.isStopping = true;
    this.#updateButtons();
  }
  add(event, file) {
    if (!file) {
      if (this.loose) this.loose.add(event);
      else this.#showLoose();
      return;
    }
    this.reports.get(file.name)?.add(event);
    if (event.type !== 'test' && event.type !== 'end') return;
    this.#updateRow(file);
    if (file.state === 'failed') this.#showFailed(file);
  }
  update(results) {
    const {counts, states, time, isRunning, isBailedOut} = results,
      {asserts, failed, skipped, todo} = counts;
    if (!isRunning) this.isStopping = false;
    if (!results.loose.events.length) this.#dropLoose();
    else if (!this.loose) this.#showLoose();
    this.donut.show([
      {value: asserts - skipped - failed, className: 'success'},
      // a bail-out scores nothing
      {value: failed || (isBailedOut ? 1 : 0), className: 'failure'},
      {value: skipped, className: 'skipped'},
      {value: todo, className: 'todo'},
      {value: asserts || isBailedOut ? 0 : 1, className: 'nothing'}
    ]);
    this.ring.classList.toggle('running', isRunning);
    this.spinner[isRunning ? 'show' : 'hide']();

    const [state, title, text] = getVerdict(results);
    this.verdict.className = 'text ' + state;
    this.verdictTitle.textContent = title;
    this.verdictText.textContent = text;

    const totals = {
      files: formatNumber(states.passed + states.failed + states.stopped),
      tests: formatNumber(counts.tests),
      asserts: formatNumber(asserts),
      failed: formatNumber(failed),
      skipped: formatNumber(skipped),
      todo: formatNumber(todo),
      time: isRunning || time === null ? '' : formatTime(time)
    };
    for (const name in totals) this.totals[name].textContent = totals[name];
    this.#updateButtons();
  }

  #showLoose() {
    this.loose = new Report(this.results.loose.events);
    this.panes.after(
      h('section', {id: 'loose'}, h('h2', null, 'Outside any file'), this.loose.node)
    );
  }
  #dropLoose() {
    this.loose?.node.parentNode.remove();
    this.loose = null;
  }
  #drawRow(file) {
    const [, name] = split(file.name),
      attributes = {'data-file': file.name},
      line = [
        drawTick(file.name, name),
        this.layout
          ? h('a', {class: 'name', href: '#' + encodeURI(file.name)}, name)
          : h('span', {class: 'name'}, name),
        ' ',
        h('small'),
        ' ',
        h('small', {class: 'time'}),
        ' ',
        h('button', {name: 'one', value: file.name, 'aria-label': 'Run ' + name}, 'Run')
      ],
      row = this.layout
        ? h('div', attributes, line)
        : h('details', attributes, h('summary', null, line));
    this.rows.set(file.name, row);
    this.#updateRow(file);
    if (!this.layout && this.opened.has(file.name)) this.#open(file);
    return row;
  }
  #updateRow(file) {
    const row = this.rows.get(file.name),
      [count, time] = row.querySelectorAll('small'),
      hadFailed = row.classList.contains('failed');
    row.className = 'file ' + file.state;
    if (row.parentNode && hadFailed !== (file.state === 'failed')) {
      const [total, failed] = ['.file', '.file.failed'].map(
        selector => row.parentNode.querySelectorAll(selector).length
      );
      row.parentNode.querySelector('small').textContent = describeFolder(total, failed);
    }
    count.textContent = describe(file);
    time.textContent = file.time === null ? '' : formatTime(file.time);
    if (this.detailed === file.name) {
      this.detail.querySelector('p').textContent = this.#summary(file);
    }
  }
  #updateButtons() {
    const {run, failed, stop, clear} = this.buttons,
      {isRunning, states} = this.results;
    run.textContent = (this.selected.length ? 'Run ' : 'Run all ') + plural(this.count, 'file');
    run.disabled = isRunning || !this.count;
    failed.textContent = 'Run failed (' + formatNumber(states.failed) + ')';
    failed.disabled = isRunning || !states.failed;
    stop.textContent = this.isStopping ? 'Stopping…' : 'Stop';
    stop.disabled = !isRunning || this.isStopping;
    clear.disabled = !this.selected.length;
    this.side.disabled = isRunning;
    document.body.classList.toggle('busy', isRunning);
  }
  #tick() {
    const selected = new Set(this.selected),
      shown = new Set(Object.keys(this.known));
    for (const node of this.list.querySelectorAll('[name="q"]')) {
      node.checked = selected.has(node.value);
      shown.add(node.value);
    }
    // an entry with no line of its own, such as a pattern, stands beside the groups
    const others = this.selected.filter(entry => !shown.has(entry)).map(entry => [entry, null]);
    this.groups.replaceChildren(
      this.groups.firstElementChild,
      ...[...Object.entries(this.known), ...others].map(([entry, files]) => {
        const node = drawTick(entry, entry);
        node.checked = selected.has(entry);
        return h('label', null, node, ' ', entry, ' ', files && h('small', null, files.length));
      })
    );
    this.groups.hidden = this.groups.children.length < 2;
  }
  #summary(file) {
    return describe(file) + (file.time === null ? '' : ', ' + formatTime(file.time));
  }
  #drawLinks(file) {
    return h(
      'p',
      {class: 'links'},
      this.getLinks(file.name).flatMap(link => [link, ' '])
    );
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
    row.append(this.#report(file), this.#drawLinks(file));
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
    node.querySelector('.links')?.remove();
    this.reports.delete(file.name);
  }

  // side by side

  #showDetail(file) {
    this.rows.get(this.detailed)?.removeAttribute('aria-current');
    this.detailed = file ? file.name : '';
    this.reports.clear();
    if (!file) {
      this.detail.replaceChildren(h('p', null, 'Pick a file to see its report.'));
      return;
    }
    this.rows.get(file.name).setAttribute('aria-current', 'true');
    this.detail.replaceChildren(
      h('h2', null, file.name),
      h('p', null, this.#summary(file)),
      this.#report(file),
      this.#drawLinks(file)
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
    this.detailed = '';
    if (!file) return;
    this.#open(file);
    this.rows.get(file.name).scrollIntoView({block: 'nearest'});
  }
}

export default View;
