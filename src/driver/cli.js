// @ts-self-types="./cli.d.ts"

import {readFileSync} from 'node:fs';
import process from 'node:process';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';

import {
  getOptions,
  getConfig,
  initReporter,
  noFilesMessage,
  showInfo,
  printFlagOptions,
  runtime
} from '../utils/config.js';
import {getReporter, setReporter} from '../test.js';
import {selectTimer} from '../utils/timer.js';
import {closeRun} from '../utils/close-run.js';
import {createControlFetch, isProtocolMismatch} from '../utils/controlFetch.js';

const getServerUrl = () => {
  if (process.env.TAPE6_SERVER_URL) return process.env.TAPE6_SERVER_URL;
  const host = process.env.HOST || 'localhost',
    port = process.env.PORT || '3000';
  return `http://${host}:${port}`;
};

// --browsers (fan-out) overrides --browser; the singular value is the
// one-element fallback, so a single validation covers both paths
export const resolveBrowsers = (listValue, singular, supportedBrowsers) => {
  let browsers = String(listValue || '')
    .split(',')
    .map(name => name.trim())
    .filter(Boolean);
  if (browsers.includes('all')) browsers = [...supportedBrowsers];
  browsers = [...new Set(browsers)];
  if (!browsers.length) browsers = [singular];
  const badBrowser = browsers.find(name => !supportedBrowsers.includes(name));
  return badBrowser === undefined ? {browsers} : {badBrowser};
};

const drive = async ({packageUrl, commandName, description, supportedBrowsers, TestWorker}) => {
  const rootFolder = process.cwd();
  const controlFetch = createControlFetch(rootFolder);

  const getVersion = () => {
    // by convention the caller is bin/<commandName>.js — package.json is one up
    const pkgPath = fileURLToPath(new URL('../package.json', packageUrl));
    return JSON.parse(readFileSync(pkgPath, 'utf8')).version;
  };

  const showSelf = () => {
    const self = new URL(packageUrl);
    if (self.protocol === 'file:') {
      console.log(fileURLToPath(self));
    } else {
      console.log(self);
    }
    process.exit(0);
  };

  const showVersion = () => {
    console.log(commandName + ' ' + getVersion());
    process.exit(0);
  };

  const showHelp = () => {
    console.log(commandName + ' ' + getVersion() + ' — ' + description + '\n');
    console.log('Usage: ' + commandName + ' [options] [patterns...]\n');
    const options = [
      ['--flags, -f <flags>', 'Set reporter flags (env: TAPE6_FLAGS)'],
      ['--par, -p <n>', 'Set parallelism level (env: TAPE6_PAR)'],
      [
        '--browser, -b <name>',
        `Browser engine: ${supportedBrowsers.join('|')} (env: TAPE6_BROWSER, default: ${supportedBrowsers[0]})`
      ],
      [
        '--browsers <list>',
        'Run several engines: comma-separated or "all" (env: TAPE6_BROWSERS; overrides --browser)'
      ],
      [
        '--server-url, -u <url>',
        'Server URL (env: TAPE6_SERVER_URL, default: http://localhost:3000)'
      ],
      [
        '--start-server',
        "Start a tape6-server for this run (on a free port if the URL's is taken)"
      ],
      ['--h2', 'HTTP/2 mode: https server URL, --h2 self-launch (env: TAPE6_PROTOCOL=h2)'],
      ['--info', 'Show configuration info and exit'],
      ['--self', 'Print the path to this script and exit'],
      ['--help, -h', 'Show this help message and exit'],
      ['--version, -v', 'Show version and exit']
    ];
    console.log('Options:');
    const width = options.reduce((max, [flag]) => Math.max(max, flag.length), 0) + 2;
    for (const [flag, desc] of options) {
      console.log('  ' + flag.padEnd(width) + desc);
    }
    printFlagOptions();
    process.exit(0);
  };

  const requireServer = async (serverUrl, h2) => {
    let isMismatch = false;
    try {
      const response = await controlFetch(serverUrl + '/--tests');
      // 400: the server is there, and its configured list has a mistake
      if (response.ok || response.status === 400) return;
    } catch (error) {
      isMismatch = isProtocolMismatch(error);
    }
    console.error(
      isMismatch
        ? `Error: a TLS request to ${serverUrl} got a plaintext HTTP answer — ` +
            'an h1 (non-TLS) server is listening there.\n' +
            'Stop it, or drop --h2 / use an http: --server-url to match it.\n'
        : `Error: tape6-server is not reachable at ${serverUrl}\n\n` +
            'Start it manually:\n' +
            `  npx tape6-server${h2 ? ' --h2' : ''}\n\n` +
            'Or re-run with --start-server:\n' +
            `  ${commandName} --start-server --flags FO\n`
    );
    process.exit(1);
  };

  // ready when the child itself says where it listens: on a shared port, an
  // answer to a request may come from another project's server
  const launchServer = (serverUrl, port, h2) =>
    new Promise((resolve, reject) => {
      // this module ships inside tape-six — its own server bin is two levels up
      const serverBin = fileURLToPath(new URL('../../bin/tape6-server.js', import.meta.url)),
        url = new URL(serverUrl),
        // h2 server mode is Node-only (tape6-server refuses it elsewhere), so
        // under Bun/Deno the h2 server child runs on PATH's node
        execPath = h2 && runtime.name !== 'node' ? 'node' : process.execPath,
        child = spawn(execPath, h2 ? [serverBin, '--h2'] : [serverBin], {
          cwd: rootFolder,
          stdio: ['ignore', 'pipe', 'pipe'],
          detached: false,
          env: {...process.env, HOST: url.hostname, PORT: port}
        });

      let output = '',
        isReady = false;
      const fail = reason => {
        clearTimeout(timer);
        reject(new Error(`tape6-server ${reason} on ${url.hostname}:${port}\n${output.trim()}`));
      };
      const collect = chunk => {
        if (isReady) return; // read and dropped: a full pipe would block the child
        output += chunk;
        const opened = /^Open (\S+)\/ in your browser$/m.exec(output);
        if (!opened) return;
        isReady = true;
        clearTimeout(timer);
        child.unref();
        url.port = new URL(opened[1]).port;
        resolve({child, serverUrl: url.href.replace(/\/+$/, '')});
      };
      child.stdout.on('data', collect);
      child.stderr.on('data', collect);
      child.on('error', error => fail(`failed to launch (${error.message})`));
      child.on('close', code => fail(`exited with code ${code} while starting`));
      const timer = setTimeout(() => {
        child.kill();
        fail('did not start in 15s');
      }, 15000);
    });

  const startOwnServer = async (serverUrl, h2) => {
    try {
      return await launchServer(serverUrl, new URL(serverUrl).port || '3000', h2);
    } catch (error) {
      if (!/already in use|EADDRINUSE/.test(error.message)) throw error;
      return launchServer(serverUrl, '0', h2);
    }
  };

  const options = getOptions({
    '--self': {fn: showSelf, isValueRequired: false},
    '--start-server': {isValueRequired: false},
    '--h2': {isValueRequired: false},
    '--info': {isValueRequired: false},
    '--server-url': {aliases: ['-u'], initialValue: getServerUrl(), isValueRequired: true},
    '--browser': {
      aliases: ['-b'],
      initialValue: process.env.TAPE6_BROWSER || supportedBrowsers[0],
      isValueRequired: true
    },
    '--browsers': {initialValue: process.env.TAPE6_BROWSERS || '', isValueRequired: true},
    '--help': {aliases: ['-h'], fn: showHelp, isValueRequired: false},
    '--version': {aliases: ['-v'], fn: showVersion, isValueRequired: false}
  });

  // mirrors tape6-server's flag > env > config resolution, so the URL scheme
  // below agrees with the protocol a self-launched server will pick
  let protocol = options.optionFlags['--h2'] === '' ? 'h2' : process.env.TAPE6_PROTOCOL || '';
  if (!protocol) protocol = (await getConfig(rootFolder)).server?.protocol || 'h1';

  let serverUrl = options.optionFlags['--server-url'].replace(/\/+$/, '');
  if (protocol === 'h2') serverUrl = serverUrl.replace(/^http:/i, 'https:');
  // an explicit https: --server-url means TLS regardless of --h2
  const secure = /^https:/i.test(serverUrl);

  options.flags.serverUrl = serverUrl;
  options.flags.browser = options.optionFlags['--browser'];

  const resolved = resolveBrowsers(
    options.optionFlags['--browsers'],
    options.flags.browser,
    supportedBrowsers
  );
  if (resolved.badBrowser !== undefined) {
    console.error(
      `Error: unsupported browser "${resolved.badBrowser}". Choose one of: ${supportedBrowsers.join(', ')}.`
    );
    await new Promise(r => process.stderr.write('', r));
    process.exitCode = 1;
    return;
  }
  const browsers = resolved.browsers;

  await Promise.all([initReporter(getReporter, setReporter, options.flags), selectTimer()]);

  if (options.optionFlags['--info'] === '') {
    showInfo(options, []);
    await new Promise(r => process.stdout.write('', r));
    process.exitCode = 0;
    return;
  }

  const startServer = options.optionFlags['--start-server'] === '';

  let serverChild = null;
  if (startServer) {
    try {
      ({child: serverChild, serverUrl} = await startOwnServer(serverUrl, secure));
    } catch (error) {
      console.error('Error: ' + error.message);
      process.exit(1);
    }
    process.once('exit', () => serverChild.kill());
    options.flags.serverUrl = serverUrl;
  } else {
    await requireServer(serverUrl, secure);
  }

  console.log(
    `Connected to ${serverUrl} (${serverChild ? 'self-launched' : 'external'}); ` +
      (browsers.length > 1 ? `browsers: ${browsers.join(', ')}` : `browser: ${browsers[0]}`)
  );

  process.on('uncaughtException', (error, origin) => {
    console.error('UNHANDLED ERROR:', origin, error);
    process.exit(1);
  });

  // a lost answer is no empty one: `fetch` refuses some ports, and a server can stop
  const ask = async request => {
    const url = serverUrl + request;
    try {
      const response = await controlFetch(url),
        isJson = response.ok || response.status === 400;
      return {isOk: response.ok, answer: isJson ? await response.json() : null};
    } catch (error) {
      console.error(`Error: no answer from ${url}: ${error.cause?.message || error.message}`);
      process.exit(1);
    }
  };

  const {isOk, answer} = await ask(
      options.files.length
        ? '/--patterns?' + options.files.map(p => 'q=' + encodeURIComponent(p)).join('&')
        : '/--tests'
    ),
    files = isOk ? answer : [],
    message = answer?.error?.message;

  if (!files.length) {
    console.log(
      message ||
        (await noFilesMessage(
          options.files,
          rootFolder,
          'browser',
          'No test files found on the server.'
        ))
    );
    process.exit(1);
  }

  const importmapAnswer = await ask('/--importmap'),
    importmap = importmapAnswer.isOk ? importmapAnswer.answer : null;

  const failedBrowsers = [];
  for (let i = 0; i < browsers.length; ++i) {
    const browser = browsers[i];
    if (i) {
      // fresh reporter per engine (correct per-engine counts and summary):
      // initReporter() only constructs into an empty slot
      setReporter(null);
      await initReporter(getReporter, setReporter, options.flags);
    }
    if (browsers.length > 1) console.log(`\nBrowser: ${browser}`);

    const reporter = getReporter(),
      worker = new TestWorker(reporter, options.parallel, {
        ...options.flags,
        browser,
        serverUrl,
        importmap
      });

    reporter.report({type: 'test', test: 0});

    await new Promise(resolve => {
      worker.done = () => resolve();
      worker.execute(files);
    });

    const hasFailed = closeRun(reporter, worker.stopRequested);

    await worker.cleanup();

    if (hasFailed) failedBrowsers.push(browser);
  }

  if (browsers.length > 1) {
    console.log(
      '\nBrowsers: ' +
        browsers.map(name => name + (failedBrowsers.includes(name) ? ' FAIL' : ' PASS')).join(', ')
    );
  }

  serverChild?.kill();
  await new Promise(r => process.stdout.write('', r));
  process.exitCode = failedBrowsers.length ? 1 : 0;
};

// an open browser holds the process, so an error in here has to end it
export const runDriverCli = config =>
  drive(config).catch(error => {
    console.error('ERROR:', error);
    process.exit(1);
  });

export default runDriverCli;
