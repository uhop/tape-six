// @ts-self-types="./config.d.ts"

import {promises as fsp, readFileSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';

import {DEFAULT_START_LIMIT} from './EventServer.js';
import {listing, wildToRe} from './listing.js';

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

const exclude = (files, pattern) => {
  const excluded = new Set();
  for (const file of files) {
    if (pattern.test(file)) excluded.add(file);
  }
  return files.difference(excluded);
};

export const resolvePatterns = async (rootFolder, patterns) => {
  let result = new Set();
  for (const item of patterns) {
    if (item.length && item[0] == '!') {
      result = exclude(result, wildToRe(rootFolder, item.substring(1)));
    } else {
      for await (const file of listing(rootFolder, item)) {
        result.add(file);
      }
    }
  }

  const files = [];
  for (const file of result) {
    files.push(path.relative(rootFolder, file));
  }
  return files;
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

const getTestPatterns = async (rootFolder, type, traceFn) => {
  const {cfg, source} = await readConfig(rootFolder, traceFn);

  let patterns = [];
  if (cfg[type]) {
    if (Array.isArray(cfg[type])) {
      patterns = patterns.concat(cfg[type]);
    } else if (typeof cfg[type] == 'string') {
      patterns.push(cfg[type]);
    }
  }

  if (type !== 'browser') {
    if (Array.isArray(cfg.cli)) {
      patterns = patterns.concat(cfg.cli);
    } else if (typeof cfg.cli == 'string') {
      patterns.push(cfg.cli);
    }
  }

  if (Array.isArray(cfg.tests)) {
    patterns = patterns.concat(cfg.tests);
  } else if (typeof cfg.tests == 'string') {
    patterns.push(cfg.tests);
  }

  return {patterns, source};
};

export const resolveTests = async (rootFolder, type, traceFn) =>
  resolvePatterns(rootFolder, (await getTestPatterns(rootFolder, type, traceFn)).patterns);

// a Windows shell can pass a single-quoted argument on with its quotes
const quotedPattern = /^(['"]).*\1$/;

export const noFilesMessage = async (files, rootFolder, type, headline = 'No files found.') => {
  const {patterns, source} = files.length
      ? {patterns: files, source: 'the command line'}
      : await getTestPatterns(rootFolder, type || runtime.name),
    lines = [headline, `Patterns from ${source}:`];
  if (!patterns.length) lines.push('  none');
  let unquoted = null;
  for (const pattern of patterns) {
    if (!quotedPattern.test(pattern)) {
      lines.push('  ' + pattern);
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

  if (runtime.name === 'deno') {
    Deno.env.set('TAPE6_FLAGS', flags);
  } else if (runtime.name === 'bun') {
    Bun.env.TAPE6_FLAGS = flags;
  } else {
    process.env.TAPE6_FLAGS = flags;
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
  if (files.length) return resolvePatterns(rootFolder, files);
  return resolveTests(rootFolder, type || runtime.name);
};

export const showInfo = (options, files) => {
  const reporterType = getReporterType();
  console.log('Runtime: ', runtime.name);
  console.log('Reporter:', reporterType);
  console.log('Parallel:', options.parallel);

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
