// the switches of the page that the address keeps, by the letter of their flag
const switches = {
  failureOnly: {letter: 'f', isOn: false},
  showData: {letter: 'd', isOn: true},
  showStack: {letter: 's', isOn: false}
};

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
  j: 'useJsonL',
  c: 'noConsoleCapture',
  h: 'hideStreams'
};

// an entry of a list of files, as the list spells it
const toName = entry => {
  const name = entry.replace(/^\.?\/+/, '') || '.';
  return name.length > 1 && name.endsWith('/') ? name.slice(0, -1) : name;
};

const readFlags = flags => {
  const options = {flags};
  for (const [name, {isOn}] of Object.entries(switches)) options[name] = isOn;
  for (const flag of flags) {
    const letter = flag.toLowerCase(),
      name = optionNames[letter];
    if (name) options[name] = letter !== flag;
  }
  return options;
};

const readParallel = text => (text > 0 ? Math.min(100, Math.max(1, Number(text))) : 1);

/** What the query of an address says: the files, the options of a run, and the view. */
export const readAddress = search => {
  const query = new URLSearchParams(search);
  return {
    q: query.getAll('q').map(toName),
    options: readFlags(query.getAll('flags').join('')),
    parallel: readParallel(query.get('par')),
    view: query.get('view') || ''
  };
};

const format = query => {
  // a query may hold these two as they are
  const text = query.toString().replaceAll('%2F', '/').replaceAll('%40', '@');
  return text && '?' + text;
};

/** The query with other files. */
export const withFiles = (search, q) => {
  const query = new URLSearchParams(search);
  query.delete('q');
  for (const entry of q) query.append('q', entry);
  return format(query);
};

/** The query with a switch of the page turned on or off. */
export const withSwitch = (search, name, isOn) => {
  const query = new URLSearchParams(search),
    {letter, isOn: isUsual} = switches[name],
    others = [...query.getAll('flags').join('')].filter(flag => flag.toLowerCase() !== letter),
    flags = others.join('') + (isOn === isUsual ? '' : isOn ? letter.toUpperCase() : letter);
  query.delete('flags');
  if (flags) query.set('flags', flags);
  return format(query);
};
