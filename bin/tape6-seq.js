#!/usr/bin/env node

import process from 'node:process';
import {fileURLToPath} from 'node:url';

import {
  getOptions,
  initFiles,
  noFilesMessage,
  printFatal,
  initReporter,
  showInfo,
  printVersion,
  printHelp,
  printFlagOptions
} from '../src/utils/config.js';

import {
  getReporter,
  setReporter,
  setConfiguredFlag,
  testRunner,
  hasAbandonedTests
} from '../src/test.js';
import {selectTimer} from '../src/utils/timer.js';
import {closeRun} from '../src/utils/close-run.js';
import {reportFilter} from '../src/utils/name-filter.js';
import {openReport} from '../src/utils/report-to.js';
import {isStopTest} from '../src/State.js';

import TestWorker from '../src/runners/seq/TestWorker.js';

setConfiguredFlag(true);

const rootFolder = process.cwd();

const showSelf = () => {
  const self = new URL(import.meta.url);
  if (self.protocol === 'file:') {
    console.log(fileURLToPath(self));
  } else {
    console.log(self);
  }
  process.exit(0);
};

const showVersion = () => {
  printVersion('tape6-seq');
  process.exit(0);
};

const showHelp = () => {
  printHelp(
    'tape6-seq',
    'Tape6 test runner (sequential, in-process)',
    'tape6-seq [options] [files...]',
    [
      ['--flags, -f <flags>', 'Set reporter flags (env: TAPE6_FLAGS)'],
      ['--par, -p <n>', 'Set parallelism level (env: TAPE6_PAR)'],
      ['--filter <text>', 'Run the tests whose names hold the text (env: TAPE6_FILTER)'],
      ['--report-to <address>', 'Send the results to a tape6-server, such as devbox:3000'],
      ['--info', 'Show configuration info and exit'],
      ['--self', 'Print the path to this script and exit'],
      ['--help, -h', 'Show this help message and exit'],
      ['--version, -v', 'Show version and exit']
    ]
  );
  printFlagOptions();
  process.exit(0);
};

const main = async () => {
  const currentOptions = getOptions({
    '--self': {fn: showSelf, isValueRequired: false},
    '--info': {isValueRequired: false},
    '--filter': {isValueRequired: true},
    '--report-to': {isValueRequired: true},
    '--help': {aliases: ['-h'], fn: showHelp, isValueRequired: false},
    '--version': {aliases: ['-v'], fn: showVersion, isValueRequired: false}
  });

  const [files] = await Promise.all([
    initFiles(currentOptions.files, rootFolder),
    initReporter(getReporter, setReporter, currentOptions.flags),
    selectTimer()
  ]);

  const console = globalThis.console;

  process.on('uncaughtException', (error, origin) => {
    // a test file's own handler, from index.js, abandons the test it escaped
    if (isStopTest(error)) return;
    console.error('UNHANDLED ERROR:', origin, error);
    process.exit(1);
  });

  if (currentOptions.optionFlags['--info'] === '') {
    showInfo(currentOptions, files);
    await new Promise(r => process.stdout.write('', r));
    process.exitCode = 0;
    return;
  }

  if (!files.length) {
    console.log(await noFilesMessage(currentOptions.files, rootFolder));
    await new Promise(r => process.stdout.write('', r));
    process.exitCode = 1;
    return;
  }

  const report = await openReport(currentOptions, rootFolder),
    reporter = report.listen(getReporter()),
    worker = new TestWorker(reporter, 1, {...currentOptions.flags, testRunner});

  reporter.report({type: 'test', test: 0});

  await new Promise(resolve => {
    worker.done = () => resolve();
    worker.execute(files);
  });

  reportFilter(reporter, currentOptions.filter, reporter.state, worker.stopRequested);

  const hasFailed = closeRun(reporter, worker.stopRequested);
  await report.finish();

  await reporter.flush();
  process.exitCode = hasFailed ? 1 : 0;
  // the timers of an abandoned body or of a file stuck loading would keep the process alive
  if (hasAbandonedTests() || worker.timedOutTasks.size) process.exit();
};

main().catch(error => {
  printFatal(error);
  process.exit(1);
});
