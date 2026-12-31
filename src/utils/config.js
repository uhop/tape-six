// @ts-self-types="./config.d.ts"

import {promises as fsp, readFileSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';

import {DEFAULT_START_LIMIT} from './EventServer.js';
import {findFiles} from './find-files.js';

export const printVersion = commandName => {
  const pkgJsonPath = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../package.json'
    ),
    version = JSON.parse(readFileSync(pkgJsonPath, 'utf8')).version;
  console.log(commandName + ' ' + version);
};

export const printHelp = (commandName, description, usage, options) => {
  const pkgJsonPath = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../package.json'
    ),
    version = JSON.parse(readFileSync(pkgJsonPath, 'utf8')).version;
  console.log(commandName + ' ' + version + ' \u2014 ' + description + '\n');
  console.log('Usage: ' + usage + '\n');
  if (options) {
    console.log('Options:');
    const width = options.reduce((max, [flag]) => Math.max(max, flag.length), 0) + 2;
    for (const [flag, desc] of options) {
      console.log('  ' + flag.padEnd(width) + desc);
    }
  }
};

const flagDefs = {
  f: {name: 'failureOnly', description: 'Show failed tests only'},
  t: {name: 'showTime', description: 'Show test execution time'},
  b: {name: 'showBanner', description: 'Show the banner'},
  d: {name: 'showData', description: 'Show test data'},
  o: {name: 'failOnce', description: 'Stop after first failure'},
  s: {name: 'showStack', description: 'Show stack traces', webApp: true},
  l: {name: 'showLog', description: 'Show console log output', webApp: true},
  n: {name: 'showAssertNumber', description: 'Show assertion numbers'},
  m: {name: 'monochrome', description: 'Disable colors (monochrome)'},
  j: {name: 'useJsonL', description: 'Use JSONL reporter', webApp: true},
  c: {name: 'noConsoleCapture', description: 'Disable console capture'},
  h: {name: 'hideStreams', description: 'Hide streams'}
};

export const printFlagOptions = () => {
  const flags = Object.entries(flagDefs),
    print = ([flag, {description}]) => console.log('  ' + flag.toUpperCase() + '  ' + description);
  console.log('\nFlags (uppercase = on, lowercase = off):');
  flags.filter(([, def]) => !def.webApp).forEach(print);
  console.log("\nWeb application only (the ?flags= query of tape6-server's page):");
  flags.filter(([, def]) => def.webApp).forEach(print);
};

const readConfig = async (rootFolder, traceFn) => {
  let cfg = null,
    source = 'tape6.json';

  try {
    cfg = JSON.parse(await fsp.readFile(path.join(rootFolder, 'tape6.json')));
  } catch {
    traceFn && traceFn('Cannot read tape6.json');
  }

  if (!cfg) {
    source = 'the "tape6" section of package.json';
    try {
      const pkg = JSON.parse(await fsp.readFile(path.join(rootFolder, 'package.json')));
      cfg = pkg.tape6;
    } catch {
      traceFn && traceFn('Cannot read package.json');
    }
  }

  if (!cfg) {
    cfg = {tests: ['/tests/test-*.js', '/tests/test-*.mjs'], cli: ['/tests/test-*.cjs']};
    source = 'the defaults';
  }

  return {cfg, source};
};

export const getConfig = async (rootFolder, traceFn) => (await readConfig(rootFolder, traceFn)).cfg;

/** The `name` of the project's `package.json`, or else its folder's. */
export const getProjectName = async rootFolder => {
  try {
    const {name} = JSON.parse(await fsp.readFile(path.join(rootFolder, 'package.json')));
    if (name) return name;
  } catch {
    // a project needs no package.json
  }
  return path.basename(rootFolder);
};

// a group is a pattern or a list of them: `importmap` and `server` are none
const getGroup = (cfg, name) => {
  const list = Object.hasOwn(cfg, name) ? [cfg[name]].flat() : [];
  return list.length && list.every(item => typeof item == 'string') ? list : null;
};

// the groups of a run that names no files
const getUsualGroups = (cfg, type) =>
  (type === 'browser' ? ['browser', 'tests'] : [type, 'cli', 'tests']).filter(name =>
    getGroup(cfg, name)
  );

const toReferences = names => names.map(name => '@' + name);

// a Windows shell can pass a single-quoted argument on with its quotes
const quotedPattern = /^(['"]).*\1$/;

const describePatterns = (headline, patterns) => {
  const lines = [headline];
  let unquoted = null;
  for (const [pattern, note] of patterns) {
    if (!quotedPattern.test(pattern)) {
      lines.push('  ' + pattern + (note ? ': ' + note : ''));
      continue;
    }
    lines.push('  ' + pattern + ' (arrived with its quotes)');
    unquoted ??= pattern.slice(1, -1);
  }
  if (unquoted !== null) {
    lines.push(`In npm scripts, quote patterns with escaped double quotes: \\"${unquoted}\\".`);
  }
  return lines.join('\n');
};

export class FileListError extends Error {
  constructor(problems) {
    super(describePatterns('Cannot tell which test files to run:', problems));
    this.name = 'FileListError';
  }
}

const NOTHING_TO_EXCLUDE_FROM = 'starts with an exclusion, and has no files before it';

// with no `patterns`, the usual files
const resolveFiles = async (rootFolder, patterns, type, traceFn) => {
  const {cfg} = await readConfig(rootFolder, traceFn),
    problems = new Map(),
    fail = (entry, note) => (problems.set(entry, note), new Set());

  // the usual groups make one list, so an exclusion in `tests` reaches the files of `cli`
  const resolveUsual = () => {
    const names = getUsualGroups(cfg, type),
      list = names.flatMap(name => getGroup(cfg, name));
    if (list[0]?.[0] === '!') return fail('@' + names[0], NOTHING_TO_EXCLUDE_FROM);
    return resolveList(list, {isUsual: true, trail: []});
  };

  let usualFiles = null;
  const getUsualFiles = async () => (usualFiles ??= await resolveUsual());

  const resolveGroup = (name, {isUsual, trail}) => {
    const list = getGroup(cfg, name),
      entry = '@' + name;
    if (!list) {
      const names = Object.keys(cfg).filter(key => getGroup(cfg, key));
      return fail(entry, 'no such group, there are ' + toReferences(names).join(', '));
    }
    if (trail.includes(name)) {
      const loop = [...trail.slice(trail.indexOf(name)), name];
      return fail(entry, 'contains itself, ' + toReferences(loop).join(' -> '));
    }
    if (list[0][0] === '!') return fail(entry, NOTHING_TO_EXCLUDE_FROM);
    return resolveList(list, {isUsual, trail: [...trail, name]});
  };

  // `excludedFrom`: the files that an exclusion takes from
  const resolveItem = async (item, {isUsual}, excludedFrom) => {
    const {files, folder, problem} = await findFiles(rootFolder, item);
    if (problem) return fail(item, problem);
    if (files) return new Set(files);
    const isInside = name => folder === '.' || name.startsWith(folder + '/');
    if (excludedFrom) return new Set([...excludedFrom].filter(isInside));
    if (isUsual) return fail(item, 'a folder, name the files in it, such as ' + folder + '/*.js');
    const inside = new Set([...(await getUsualFiles())].filter(isInside));
    return inside.size ? inside : fail(item, 'no test files in this folder');
  };

  const resolveList = async (list, context, result = new Set()) => {
    for (const entry of list) {
      const isExclusion = entry[0] === '!',
        item = isExclusion ? entry.slice(1) : entry,
        files = await (item[0] === '@'
          ? resolveGroup(item.slice(1), context)
          : resolveItem(item, context, isExclusion ? result : null));
      result = isExclusion ? result.difference(files) : result.union(files);
    }
    return result;
  };

  const startsFromUsual = !patterns || patterns[0]?.[0] === '!',
    result = await resolveList(
      patterns ?? [],
      {isUsual: false, trail: []},
      startsFromUsual ? await getUsualFiles() : new Set()
    );
  if (problems.size) throw new FileListError(problems);
  return [...result].map(name => path.normalize(name));
};

export const resolvePatterns = (rootFolder, patterns, type = runtime.name) =>
  resolveFiles(rootFolder, patterns, type);

export const resolveTests = (rootFolder, type, traceFn) =>
  resolveFiles(rootFolder, null, type, traceFn);

const runtimeGroups = ['browser', 'cli', 'node', 'bun', 'deno'];

export const listFiles = async (rootFolder, type = runtime.name) => {
  const {cfg} = await readConfig(rootFolder),
    usual = getUsualGroups(cfg, type),
    groups = {};
  for (const name of Object.keys(cfg)) {
    if (!getGroup(cfg, name) || (runtimeGroups.includes(name) && !usual.includes(name))) continue;
    const entry = '@' + name;
    try {
      groups[entry] = await resolvePatterns(rootFolder, [entry], type);
    } catch (error) {
      // choosing the group tells what is wrong with it
      if (!(error instanceof FileListError)) throw error;
      groups[entry] = [];
    }
  }
  try {
    return {files: await resolveTests(rootFolder, type), groups};
  } catch (error) {
    if (!(error instanceof FileListError)) throw error;
    return {files: [], groups, problem: error.message};
  }
};

export const noFilesMessage = async (files, rootFolder, type, headline = 'No files found.') => {
  const {cfg, source} = await readConfig(rootFolder),
    patterns = files.length
      ? files
      : getUsualGroups(cfg, type || runtime.name).flatMap(name => getGroup(cfg, name));
  return describePatterns(
    headline + '\nPatterns from ' + (files.length ? 'the command line' : source) + ':',
    (patterns.length ? patterns : ['none']).map(pattern => [pattern])
  );
};

/** Prints what ended a run. A wrong list of files is the user's to mend, so it has no stack. */
export const printFatal = error =>
  error instanceof FileListError ? console.log(error.message) : console.error('ERROR:', error);

export const runtime = {name: 'unknown', getEnvVar: () => undefined};

if (typeof Deno == 'object' && Deno?.version) {
  runtime.name = 'deno';
  runtime.getEnvVar = name => Deno.env.get(name);
} else if (typeof Bun == 'object' && Bun?.version) {
  runtime.name = 'bun';
  runtime.getEnvVar = name => Bun.env[name];
} else if (typeof process == 'object' && process?.versions?.node) {
  runtime.name = 'node';
  runtime.getEnvVar = name => process.env[name];
} else if (typeof window == 'object' && window?.document) {
  runtime.name = 'browser';
}

export const reporterFileNames = {
  jsonl: 'JSONLReporter.js',
  min: 'MinReporter.js',
  tap: 'TapReporter.js',
  tty: 'TTYReporter.js'
};

export const getReporterType = () => {
  if (runtime.name === 'browser') return null;
  if (runtime.getEnvVar('TAPE6_JSONL')) return 'jsonl';
  if (runtime.getEnvVar('TAPE6_MIN')) return 'min';
  if (runtime.getEnvVar('TAPE6_TAP')) return 'tap';
  return 'tty';
};

export const getReporterFileName = type => {
  const reporterType = type || getReporterType();
  return reporterFileNames[reporterType] || reporterFileNames.tty;
};

// a file that has loaded without registering a test
export const DEFAULT_START_TIMEOUT = 5_000;
export const DEFAULT_GRACE_TIMEOUT = 5_000;

const readTimeoutEnv = (name, fallback) => {
  if (runtime.name === 'browser') return fallback;
  const value = runtime.getEnvVar(name);
  if (!value) return fallback;
  const timeout = Number(value);
  if (isNaN(timeout) || timeout <= 0 || timeout === Infinity) return fallback;
  return timeout;
};

// How long a file has to start its first test: the runner's limit, and the shorter
// default an in-process worker applies once the file has loaded.
export const getStartLimit = () =>
  readTimeoutEnv('TAPE6_WORKER_START_TIMEOUT', DEFAULT_START_LIMIT);
export const getTimeoutValue = () =>
  readTimeoutEnv('TAPE6_WORKER_START_TIMEOUT', DEFAULT_START_TIMEOUT);

// Grace period a worker gets to drain (run cleanup hooks, flush) after a
// `terminate` is issued, before the parent force-kills it where the transport
// allows. See ARCHITECTURE.md § Worker control channel.
export const getGraceTimeout = () => readTimeoutEnv('TAPE6_GRACE_TIMEOUT', DEFAULT_GRACE_TIMEOUT);

// Optional wall-clock budget per file, counted from its first report (Layer 2 termination);
// 0 (default) disables it.
export const getWorkerTimeout = () => readTimeoutEnv('TAPE6_WORKER_TIMEOUT', 0);

export const flagNames = Object.fromEntries(
  Object.entries(flagDefs).map(([k, {name}]) => [k, name])
);

export const processArgs = argOptions => {
  const result = {files: [], flags: {}};
  let args = [];
  switch (runtime.name) {
    case 'browser':
      return [];
    case 'deno':
      args = Deno.args;
      break;
    case 'bun':
      args = Bun.argv.slice(2);
      break;
    case 'node':
      args = process.argv.slice(2);
      break;
  }

  const argNames = {};
  for (const argName of Object.keys(argOptions)) {
    let option = argOptions[argName];
    if (typeof option == 'function') {
      option = {fn: option, isValueRequired: true};
    } else {
      option = {...option};
    }
    option.canonicalName = argName;
    argNames[argName] = option;
    if (Array.isArray(option?.aliases)) {
      for (const alias of option.aliases) {
        argNames[alias] = option;
      }
    }
    result.flags[argName] = option?.initialValue ?? null;
  }

  for (let i = 0; i < args.length; ++i) {
    const arg = args[i],
      [name, ...values] = arg.split('=');
    let opt = argNames[name],
      value = values.join('=');

    if (!opt) {
      result.files.push(arg);
      continue;
    }

    if (opt.isValueRequired && !values.length) {
      if (++i < args.length) {
        value = args[i];
      } else {
        value = '';
      }
    }

    if (typeof opt.fn == 'function') {
      opt.fn(result.flags, name, value);
    } else {
      result.flags[opt.canonicalName] = value;
    }
  }

  return result;
};

// children read their settings from the environment
const setEnvVar = (name, value) => {
  if (runtime.name === 'deno') {
    Deno.env.set(name, value);
  } else if (runtime.name === 'bun') {
    Bun.env[name] = value;
  } else {
    process.env[name] = value;
  }
};

export const getOptions = extraOptions => {
  const args = processArgs({
    '--flags': {
      aliases: ['-f'],
      initialValue: runtime.getEnvVar('TAPE6_FLAGS') || '',
      isValueRequired: true,
      fn: (flags, _, value) => {
        flags['--flags'] += value;
      }
    },
    '--par': {
      aliases: ['-p'],
      initialValue: runtime.getEnvVar('TAPE6_PAR') || '',
      isValueRequired: true
    },
    ...extraOptions
  });

  const flags = args.flags['--flags'],
    options = {flags: {flags}, parallel: 1, files: args.files, optionFlags: args.flags};

  setEnvVar('TAPE6_FLAGS', flags);

  // a runner that takes no `--filter` runs everything, and says nothing of the variable
  if ('--filter' in args.flags) {
    options.filter = args.flags['--filter'] ?? (runtime.getEnvVar('TAPE6_FILTER') || '');
    setEnvVar('TAPE6_FILTER', options.filter);
  }

  for (let i = 0; i < flags.length; ++i) {
    const flag = flags[i].toLowerCase(),
      name = flagDefs[flag]?.name;
    if (typeof name == 'string') options.flags[name] = flag !== flags[i];
  }

  let parallel = args.flags['--par'];

  if (parallel) {
    parallel = Math.max(0, +parallel);
    if (isNaN(parallel) || parallel === Infinity) parallel = 0;
  } else {
    parallel = 0;
  }

  if (!parallel) {
    if (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) {
      parallel = navigator.hardwareConcurrency;
    } else {
      try {
        parallel = os.availableParallelism();
      } catch {
        parallel = 1;
      }
    }
  }
  options.parallel = parallel;

  // children ignore these; only the parent (EventServer) acts on them
  options.flags.graceTimeout = getGraceTimeout();
  options.flags.startTimeout = getStartLimit();
  options.flags.workerTimeout = getWorkerTimeout();

  return options;
};

export const initReporter = async (getReporter, setReporter, flags) => {
  const currentReporter = getReporter();
  if (!currentReporter) {
    const reporterType = getReporterType(),
      reporterFile = getReporterFileName(reporterType),
      CustomReporter = (await import('../reporters/' + reporterFile)).default,
      hasColors = !(
        flags.monochrome ||
        runtime.getEnvVar('NO_COLOR') ||
        runtime.getEnvVar('NODE_DISABLE_COLORS') ||
        runtime.getEnvVar('FORCE_COLOR') === '0'
      ),
      customOptions =
        reporterType === 'tap'
          ? // flat TAP stream: per-file ids restart, consumers need 1..N
            {useJson: true, renumberAsserts: true, hasColors, failOnce: flags.failOnce}
          : {...flags, hasColors},
      customReporter = new CustomReporter(customOptions);
    setReporter(customReporter);
  }
};

export const initFiles = (files, rootFolder, type) => {
  type ||= runtime.name;
  if (files.length) return resolvePatterns(rootFolder, files, type);
  return resolveTests(rootFolder, type);
};

export const showInfo = (options, files) => {
  const reporterType = getReporterType();
  console.log('Runtime: ', runtime.name);
  console.log('Reporter:', reporterType);
  console.log('Parallel:', options.parallel);
  if (options.filter) console.log('Filter:  ', options.filter);

  const names = Object.keys(options.flags),
    width = names.reduce((max, name) => Math.max(max, name.length), 0) + 1;
  console.log('Flags:', options.flags.flags || '');
  for (let i = 0; i < names.length; ++i) {
    const name = names[i];
    if (name === 'flags') continue;
    console.log('  ' + (name + ':').padEnd(width), options.flags[name]);
  }

  if (files) {
    if (files.length) {
      console.log('Files (' + files.length + '):');
      for (const file of files) {
        console.log('  /' + file);
      }
    } else {
      console.log('Files: none');
    }
  }
};
