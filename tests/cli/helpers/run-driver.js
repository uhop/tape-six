import {join} from 'node:path';

import {root, run} from './run-suite.js';

/** Runs a driver bin from `fixtures/driver/` in tape-six's own folder. */
export const runDriver = async (bin, serverUrl, args = [], extraEnv = {}, timeout = 0) => {
  const isDeno = typeof Deno == 'object',
    cmd = isDeno ? Deno.execPath() : process.execPath,
    driverArgs = [join(root, 'tests/cli/fixtures/driver', bin), '--server-url', serverUrl, ...args],
    env = {...process.env};
  for (const key of Object.keys(env)) {
    if (key.startsWith('TAPE6_')) delete env[key];
  }
  Object.assign(env, {NO_COLOR: '1', TAPE6_TAP: '1', ...extraEnv});
  const result = await run(cmd, isDeno ? ['run', '-A', ...driverArgs] : driverArgs, {
    cwd: root,
    env,
    timeout
  }).catch(error => error);
  return {
    code: result.code === undefined ? 0 : result.code,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    killed: result.killed === true
  };
};
