import {signature} from '../src/State.js';
import {formatNumber} from '../src/utils/formatters.js';

const element = (tag, className, ...children) => {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...children);
  return node;
};

const formatValue = value => {
  if (typeof value == 'string') return value;
  if (value && value[signature] === signature) {
    value = {...value};
    delete value[signature];
  }
  return JSON.stringify(value);
};

const getType = value => {
  const type = typeof value,
    className = type === 'object' && value?.constructor?.name;
  return className ? type + '/' + className : type;
};

const header = event => {
  const node = element('div', 'header');
  if (event.skip) node.append(element('span', 'text-skipped', 'SKIP'), ' ');
  if (event.todo) node.append(element('span', 'text-todo', 'TODO'), ' ');
  node.append(event.name);
  return node;
};

const row = (name, ...values) =>
  element('div', 'data', element('span', 'name', name + ':'), ...values);

const textRow = (name, text) => row(name, element('code', 'value', text));

const valueRow = (name, value) =>
  row(
    name,
    element('code', 'value', formatValue(value)),
    element('code', 'type', '- (' + getType(value) + ')')
  );

const stackRow = stack => {
  const node = row('stack', element('pre', 'value', stack + '\n'));
  node.classList.add('stack');
  return node;
};

const assertNode = event => {
  const node = element('div', 'assert ' + (event.fail ? 'failed' : 'passed'), header(event));
  if (!event.fail) return node;

  const actual = event.actual && JSON.parse(event.actual),
    error = event.error ? JSON.parse(event.error) : actual,
    isError = error?.type === 'Error' && typeof error.stack == 'string',
    stack = isError ? error.stack : event.stack;
  if (event.operator) node.append(textRow('operator', event.operator));
  if (event.expected) node.append(valueRow('expected', JSON.parse(event.expected)));
  if (event.actual) node.append(valueRow('actual', actual));
  if (event.at) node.append(textRow('at', event.at));
  if (stack) node.append(stackRow(stack));
  return node;
};

export class View {
  constructor(root) {
    this.report = root.querySelector('.report');
    this.score = root.querySelector('.score .text');
    this.legend = root.querySelector('.legend');
    this.spinner = root.querySelector('tape6-spinner');
    this.donut = root.querySelector('tape6-donut');
    this.donut.show([{value: 0, className: 'nothing'}], {
      center: {x: 100, y: 100},
      innerRadius: 40,
      radius: 90,
      startAngle: Math.PI / 2,
      emptyClass: 'nothing'
    });
    // beside the donut's <svg>, which show() clears: a new node would restart its animation
    this.donutStatus = element('div', 'donut-status');
    this.donut.append(this.donutStatus);

    this.current = this.report; // the innermost open test
  }
  add(event) {
    switch (event.type) {
      case 'test':
        {
          const node = element('div', 'test running', header(event));
          this.current.append(node);
          this.current = node;
        }
        break;
      case 'end':
        this.current.classList.replace('running', event.state);
        this.current = this.current.parentNode;
        break;
      case 'comment':
        this.current.append(element('div', 'comment text-comment', event.name));
        break;
      case 'bail-out':
        this.report.append(
          element('div', 'bail-out', 'Bail out!' + (event.name ? ' ' + event.name : ''))
        );
        break;
      case 'assert':
      case 'assertion-error':
        this.current.append(assertNode(event));
        break;
    }
  }
  update({counts, isRunning, isBailedOut}) {
    const total = counts.asserts - counts.skipped,
      success = total - counts.failed;

    this.donut.show([
      {value: success, className: 'success'},
      // a bail-out scores nothing, and an empty donut is green
      {value: counts.failed || (isBailedOut ? 1 : 0), className: 'failure'},
      {value: counts.skipped, className: 'skipped'},
      {value: counts.todo, className: 'todo'}
    ]);
    this.donutStatus.classList.toggle('running', isRunning);
    this.spinner[isRunning ? 'show' : 'hide']();

    const legend = {
      tests: counts.tests,
      asserts: counts.asserts,
      success,
      failure: counts.failed,
      skipped: counts.skipped,
      todo: counts.todo
    };
    for (const [name, value] of Object.entries(legend)) {
      this.legend.querySelector('.legend-' + name + ' .value').textContent = formatNumber(value);
    }

    this.#updateScore(success, total, counts.failed, isRunning, isBailedOut);
  }
  #updateScore(success, total, failed, isRunning, isBailedOut) {
    const hasFailed = failed > 0 || isBailedOut;
    let state = 'success-dark',
      message = 'All good!',
      result = (total > 0 ? formatNumber(100 * (success / total), 1) : '100') + '% passed';
    if (hasFailed) {
      state = 'failure-dark';
      message = 'Need some work';
    }
    if (isRunning) {
      // no verdict and no percentage before the end, but a failure shows at once
      if (!hasFailed) state = 'running-dark';
      message = 'Running tests…';
      result = formatNumber(success) + ' passed';
      if (failed) result += ', ' + formatNumber(failed) + ' failed';
    }
    this.score.className = 'text ' + state;
    this.score.querySelector('.message').textContent = message;
    this.score.querySelector('.result').textContent = result;
  }
}

export default View;
