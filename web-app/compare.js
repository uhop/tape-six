import {signature} from '../src/State.js';

const lineWidth = 72,
  // of the table that finds the common lines
  maxCells = 10_000_000;

const isName = /^[A-Za-z_$][\w$]*$/;

const printItems = (open, items, close, indent) => {
  const line = open + items.join(', ') + close;
  if (!items.length || (indent.length + line.length <= lineWidth && !line.includes('\n'))) {
    return line;
  }
  const inner = '\n' + indent + '  ';
  return open + items.map(item => inner + item + ',').join('') + '\n' + indent + close;
};

const printList = (open, list, indent) =>
  printItems(
    open + '[',
    list.map(item => print(item, indent + '  ')),
    ']',
    indent
  );

const printFields = (open, object, indent) =>
  printItems(
    open + '{',
    Object.keys(object)
      .filter(name => name !== signature)
      .sort()
      .map(
        name =>
          (isName.test(name) ? name : JSON.stringify(name)) +
          ': ' +
          print(object[name], indent + '  ')
      ),
    '}',
    indent
  );

// the kinds of values that src/State.js wraps to send them as JSON
const printWrapped = (value, indent) => {
  switch (value.type) {
    case 'Error':
      return (value.name || 'Error') + ': ' + value.message;
    case 'RegExp':
      return '/' + value.source + '/' + value.flags;
    case 'Set':
      return printList('Set ', value.value, indent);
    case 'Map':
      return printFields('Map ', value.value, indent);
    case 'Circular':
      return '[Circular]';
  }
  const text = String(value.value);
  // a class or a function without its body
  return /^(?:class|(?:async )?function\*?) [\w$]+/.exec(text)?.[0] ?? text;
};

/** A value that came as JSON, as text: fields in order of their names, short parts on one line. */
export const print = (value, indent = '') => {
  if (typeof value == 'string') return JSON.stringify(value);
  if (!value || typeof value != 'object') return String(value);
  if (Array.isArray(value)) return printList('', value, indent);
  // `undefined`, a function, and a BigInt come with no signature
  const isWrapped =
    value[signature] === signature ||
    (value.type === 'String' && Object.keys(value).join() === 'type,value');
  return isWrapped ? printWrapped(value, indent) : printFields('', value, indent);
};

const isText = value => typeof value == 'string' && value.includes('\n') && !value.includes('\r');

const toLines = (value, asText) => (asText ? value : print(value)).split(/\r?\n/);

const compareLines = (a, b) => {
  const width = b.length + 1;
  if ((a.length + 1) * width > maxCells) {
    return [...a.map(line => ['-', line]), ...b.map(line => ['+', line])];
  }
  // the number of common lines from each pair of lines on
  const common = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; --i) {
    for (let j = b.length - 1; j >= 0; --j) {
      const at = i * width + j;
      common[at] =
        a[i] === b[j] ? common[at + width + 1] + 1 : Math.max(common[at + width], common[at + 1]);
    }
  }
  const result = [];
  let i = 0,
    j = 0;
  while (i < a.length && j < b.length) {
    const at = i * width + j;
    if (a[i] === b[j]) {
      result.push([' ', a[i]]);
      ++i;
      ++j;
    } else if (common[at + width] >= common[at + 1]) {
      result.push(['-', a[i++]]);
    } else {
      result.push(['+', b[j++]]);
    }
  }
  for (; i < a.length; ++i) result.push(['-', a[i]]);
  for (; j < b.length; ++j) result.push(['+', b[j]]);
  return result;
};

/** The lines of both values, each marked: '-' is only expected, '+' only came, ' ' is in both. */
export const compare = (expected, actual) => {
  const asText =
      typeof expected == 'string' &&
      typeof actual == 'string' &&
      (isText(expected) || isText(actual)) &&
      !(expected + actual).includes('\r'),
    a = toLines(expected, asText),
    b = toLines(actual, asText);
  let start = 0,
    end = 0;
  const shorter = Math.min(a.length, b.length);
  while (start < shorter && a[start] === b[start]) ++start;
  while (end < shorter - start && a[a.length - 1 - end] === b[b.length - 1 - end]) ++end;
  const same = line => [' ', line];
  return [
    ...a.slice(0, start).map(same),
    ...compareLines(a.slice(start, a.length - end), b.slice(start, b.length - end)),
    ...a.slice(a.length - end).map(same)
  ];
};
