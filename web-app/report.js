import {getErrorChain} from '../src/State.js';
import {formatTime} from '../src/utils/formatters.js';
import {compare, print} from './compare.js';
import {h} from './dom.js';

const heading = event =>
  h(
    'span',
    {class: 'name'},
    event.skip && h('b', {class: 'skip'}, 'SKIP '),
    event.todo && h('b', {class: 'todo'}, 'TODO '),
    event.name
  );

const tags = {'-': 'del', '+': 'ins', ' ': 'span'};

const isNegative = /^(?:not|doesNot)/;

const drawValues = event => {
  if (event.actual === undefined || event.operator === 'fail') return null;
  const actual = JSON.parse(event.actual);
  // t.error() expects no error, and says so as `true`
  if (event.expected === undefined || event.operator === 'error') {
    const text = print(actual);
    return event.name.includes(text) ? null : h('pre', {class: 'values'}, text);
  }
  const lines = compare(JSON.parse(event.expected), actual);
  if (lines.every(([mark]) => mark === ' ')) {
    return [
      h('pre', {class: 'values'}, lines.map(([, text]) => text).join('\n')),
      !isNegative.test(event.operator) &&
        h('p', {class: 'values key'}, 'The expected value and the one that came print the same.')
    ];
  }
  return [
    h(
      'pre',
      {class: 'values'},
      lines.map(([mark, text]) => h(tags[mark], null, mark + ' ' + text + '\n'))
    ),
    h('p', {class: 'values key'}, h('del', null, '- expected'), ' ', h('ins', null, '+ came'))
  ];
};

const drawFailure = event => {
  const thrown = event.error ?? event.actual,
    error = thrown === undefined ? null : JSON.parse(thrown),
    isError = error?.type === 'Error' && typeof error.stack == 'string',
    stack = isError ? error.stack : event.stack,
    chain = isError ? getErrorChain(error) : null;
  return h(
    'li',
    {class: 'failure' + (event.skip || event.todo ? '' : ' failed')},
    h('p', null, heading(event), ' ', h('small', null, event.operator)),
    drawValues(event),
    chain?.causes.map(cause => h('p', null, 'cause: ', h('code', null, cause))),
    chain?.errors.map(member => h('p', null, 'error: ', h('code', null, member))),
    event.at && h('p', null, 'at ', h('code', null, event.at)),
    stack && h('pre', {class: 'stack'}, stack),
    chain?.causeStack?.length > 0 &&
      h('pre', {class: 'stack'}, 'cause:\n' + chain.causeStack.join('\n'))
  );
};

/** What a file reported, drawn from its events; more of them can follow. */
export class Report {
  constructor(events) {
    this.node = h('ul', {class: 'report'});
    this.current = this.node; // the innermost open test
    for (const event of events) this.add(event);
  }
  add(event) {
    switch (event.type) {
      case 'test':
        // the file itself has no number
        if (event.test) this.#open(event);
        break;
      case 'end':
        if (event.test) this.#close(event);
        break;
      case 'assert':
      case 'assertion-error':
        this.current.append(
          event.fail ? drawFailure(event) : h('li', {class: 'assert passed'}, heading(event))
        );
        break;
      case 'comment':
        this.current.append(h('li', {class: 'comment'}, event.name));
        break;
      case 'console':
        this.current.append(
          h('li', {class: 'console ' + event.method}, event.method + ': ' + event.name)
        );
        break;
      case 'bail-out':
        this.current.append(
          h('li', {class: 'bail-out'}, 'Bail out!' + (event.name ? ' ' + event.name : ''))
        );
        break;
    }
  }
  #open(event) {
    const list = h('ul');
    this.current.append(h('li', {class: 'test running'}, heading(event), list));
    this.current = list;
  }
  #close(event) {
    const node = this.current.parentNode;
    node.className = 'test ' + event.state;
    if (event.time !== undefined)
      this.current.before(' ', h('small', null, formatTime(event.time)));
    this.current = node.parentNode;
  }
}

export default Report;
