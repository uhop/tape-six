import path from 'node:path';
import process from 'node:process';

import ProxyReporter from '../reporters/ProxyReporter.js';
import TeeReporter from '../reporters/TeeReporter.js';
import {createCodeHash} from '../test-server/code.js';
import {getProjectName} from './config.js';
import {describeEnvironment} from './environment.js';
import {Results} from './results.js';

// a test that runs in this process can fake it
const {fetch} = globalThis;

const timeout = 10_000;

// not an error, so not the red that Bun gives to `console.error`
const say = text => process.stderr.write(text + '\n');

const refuse = message => {
  console.error('ERROR: ' + message);
  process.exit(1);
};

const getReason = error => error.cause?.message || error.message;

const getBase = address => {
  try {
    return new URL(/^https?:\/\//i.test(address) ? address : 'http://' + address).origin;
  } catch {
    return refuse(
      `--report-to takes the address of a server, such as devbox:3000, not "${address}".`
    );
  }
};

const checkServer = async (base, rootFolder) => {
  const ask = async name => {
    const response = await fetch(base + name, {signal: AbortSignal.timeout(timeout)});
    return response.ok ? response.json() : {};
  };
  let answers;
  try {
    answers = await Promise.all([ask('/--files'), ask('/--code')]);
  } catch (error) {
    return refuse(`No tape6-server answers at ${base}: ${getReason(error)}`);
  }
  const [{project, canStore}, {code}] = answers,
    own = await getProjectName(rootFolder);
  if (!canStore) return refuse(`The server at ${base} keeps no results of tests.`);
  if (project !== own) {
    return refuse(`The server at ${base} is of the project "${project}", and this is "${own}".`);
  }
  return code;
};

/**
 * Sends the result of each test file to the `tape6-server` that `--report-to` names. It ends the
 * process when the results have nowhere to go. With no address, nothing is sent.
 */
export const openReport = async ({optionFlags, filter}, rootFolder) => {
  const address = optionFlags['--report-to'];
  if (address === null) return {listen: reporter => reporter, finish: async () => {}};
  if (filter) {
    refuse('--report-to does not work with --filter: a result is of all tests of a file.');
  }

  const base = getBase(address),
    [theirs, code] = await Promise.all([
      checkServer(base, rootFolder),
      createCodeHash(rootFolder)()
    ]),
    {id, ...environment} = describeEnvironment(),
    problems = [],
    sent = [];

  const send = async (file, body) => {
    try {
      const response = await fetch(`${base}/--results/${id}/${encodeURIComponent(file)}`, {
        method: 'PUT',
        headers: {'content-type': 'application/json'},
        body,
        signal: AbortSignal.timeout(timeout)
      });
      if (!response.ok) problems.push((await response.json()).error.message);
    } catch (error) {
      problems.push(getReason(error));
    }
  };

  const results = new Results(undefined, file => {
    const {name, state, counts, time, events} = file;
    sent.push(
      send(
        name.split(path.sep).join('/'),
        JSON.stringify({...environment, state, counts, time, code, events})
      )
    );
    // a long run must not hold what it has sent
    file.events = [];
    results.loose.events = [];
  });

  say('Reporting to ' + base);
  if (theirs !== code) {
    say('The server has other code of this project, so its table fades these results.');
  }

  return {
    listen: reporter =>
      new TeeReporter(reporter, new ProxyReporter({reportTo: event => results.report(event)})),
    finish: async () => {
      await Promise.all(sent);
      if (!problems.length) return;
      say(`${problems.length} of ${sent.length} results did not reach ${base}: ${problems[0]}`);
    }
  };
};

export default openReport;
