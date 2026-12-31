#!/usr/bin/env -S deno run --allow-all --ext=js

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

import {getReporter, setReporter} from '../src/test.js';
import {selectTimer} from '../src/utils/timer.js';
import {closeRun} from '../src/utils/close-run.js';
import {reportFilter} from '../src/utils/name-filter.js';
import {openReport} from '../src/utils/report-to.js';

import TestWorker from '../src/runners/deno/TestWorker.js';

const rootFolder = Deno.cwd();

const showSelf = () => {
  const self = new URL(import.meta.url);
  if (self.protocol === 'file:') {
    console.log(fileURLToPath(self));
  } else {
    console.log(self);
  }
  Deno.exit(0);
};

const showVersion = () => {
  printVersion('tape6-deno');
  Deno.exit(0);
};

const showHelp = () => {
  printHelp('tape6-deno', 'Tape6 test runner for Deno', 'tape6-deno [options] [files...]', [
    ['--flags, -f <flags>', 'Set reporter flags (env: TAPE6_FLAGS)'],
    ['--par, -p <n>', 'Set parallelism level (env: TAPE6_PAR)'],
    ['--filter <text>', 'Run the tests whose names hold the text (env: TAPE6_FILTER)'],
    ['--report-to <address>', 'Send the results to a tape6-server, such as devbox:3000'],
    ['--info', 'Show configuration info and exit'],
    ['--self', 'Print the path to this script and exit'],
    ['--help, -h', 'Show this help message and exit'],
    ['--version, -v', 'Show version and exit']
  ]);
  printFlagOptions();
  Deno.exit(0);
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

  addEventListener('error', event => {
    console.log('UNHANDLED ERROR:', event.message);
    event.preventDefault();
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
    worker = new TestWorker(reporter, currentOptions.parallel, currentOptions.flags);

  reporter.report({type: 'test', test: 0});

  await new Promise(resolve => {
    worker.done = () => resolve();
    worker.execute(files);
  });

  reportFilter(reporter, currentOptions.filter, reporter.state, worker.stopRequested);

  const hasFailed = closeRun(reporter, worker.stopRequested);
  await report.finish();

  await new Promise(r => process.stdout.write('', r));
  process.exitCode = hasFailed ? 1 : 0;
  // Deno can't stop a blocked worker, and its process would wait for that worker to end
  if (worker.timedOutTasks.size) process.exit();
};

main().catch(error => {
  printFatal(error);
  process.exit(1);
});
