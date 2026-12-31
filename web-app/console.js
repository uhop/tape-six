const methods = ['log', 'info', 'warn', 'error', 'assert'],
  // the browser's own console has them all
  maxEvents = 1000;

const show = value => {
  switch (typeof value) {
    case 'string':
      return value;
    case 'function':
      return '[Function: ' + (value.name || '(anonymous)') + ']';
    case 'bigint':
      return value + 'n';
    case 'object':
      break;
    default:
      return String(value);
  }
  // by tag: the value belongs to another frame
  switch (Object.prototype.toString.call(value)) {
    case '[object Error]': {
      const text = String(value),
        stack = value.stack || '';
      return stack.startsWith(text) ? stack : (text + '\n' + stack).trimEnd();
    }
    case '[object Object]':
    case '[object Array]':
      try {
        return JSON.stringify(value);
      } catch {
        // a cycle or a BigInt
      }
  }
  return String(value);
};

const directives = {
  s: show,
  d: value => String(Number(value)),
  i: value => String(parseInt(value)),
  f: value => String(parseFloat(value)),
  j: show,
  o: show,
  O: show,
  c: () => ''
};

/** The text of a console call, with its `%` directives filled in. */
export const format = args => {
  const rest = [...args];
  let text = '';
  if (typeof rest[0] == 'string') {
    text = rest.shift().replace(/%([sdifjoOc%])/g, (match, name) => {
      if (name === '%') return '%';
      return rest.length ? directives[name](rest.shift()) : match;
    });
    if (rest.length) text += ' ';
  }
  return text + rest.map(show).join(' ');
};

/** Reports what a test's frame prints, `report(method, text)`, beside the browser's own console. */
export const hookConsole = (console, report) => {
  let counter = 0;
  for (const method of methods) {
    const original = console[method];
    console[method] = (...args) => {
      original.apply(console, args);
      if (method === 'assert' && args.shift()) return;
      if (++counter > maxEvents) return;
      let text;
      try {
        text = format(args);
      } catch {
        // a test must not fail because its value has no text
        text = '(a value with no text)';
      }
      report(method, text);
      if (counter === maxEvents) {
        report('info', "The rest is in the browser's own console.");
      }
    };
  }
};
