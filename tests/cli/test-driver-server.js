import http from 'node:http';

import test from '../../index.js';
import {startServer, withServer} from '../../src/server.js';
import {withTestServer} from '../../src/test-server.js';

import {root} from './helpers/run-suite.js';
import {runDriver} from './helpers/run-driver.js';

const otherProject = (_req, res) => {
  res.setHeader('content-type', 'application/json');
  res.end('["other/test-other.js"]');
};

const parse = stdout => ({
  server: /SERVER (\S+)/.exec(stdout)?.[1],
  files: /FILES (.*)/.exec(stdout)?.[1] || ''
});

const isUp = url =>
  fetch(url).then(
    async response => {
      await response.body?.cancel();
      return true;
    },
    () => false
  );

test('--start-server runs its own tests when another server holds the port', {timeout: 30000}, t =>
  withServer(otherProject, async base => {
    const result = await runDriver('listing-driver.js', base, ['--start-server']),
      {server, files} = parse(result.stdout);
    t.equal(result.code, 0, 'exits 0');
    t.matchString(files, /tests\/browser\//, "runs this project's files");
    t.notOk(/other/.test(files), "runs none of the other project's");
    t.ok(server && server !== base, 'on a port of its own');
    t.notOk(await isUp(server), 'and stops its server at the end');
    t.ok(await isUp(base), 'the other server is left alone');
  })
);

test("--start-server leaves the same project's running server alone", {timeout: 30000}, t =>
  withTestServer({rootFolder: root}, async base => {
    const result = await runDriver('listing-driver.js', base, ['--start-server']),
      {server} = parse(result.stdout);
    t.equal(result.code, 0, 'exits 0');
    t.ok(server && server !== base, 'another run may stop that one at any moment');
  })
);

test("--start-server takes the URL's port when it is free", {timeout: 30000}, async t => {
  const {base, close} = await startServer(http.createServer(otherProject));
  await close();
  const result = await runDriver('listing-driver.js', base, ['--start-server']);
  t.equal(result.code, 0, 'exits 0');
  t.equal(parse(result.stdout).server, base);
});

test('without --start-server a run uses the server it finds', {timeout: 30000}, t =>
  withServer(otherProject, async base => {
    const {server, files} = parse((await runDriver('listing-driver.js', base)).stdout);
    t.equal(server, base);
    t.equal(files, 'other/test-other.js');
  })
);

// the bin printed the error, and the open browser held the process forever
test('an error inside the driver ends the run', {timeout: 30000}, async t => {
  const {base, close} = await startServer(http.createServer(otherProject));
  await close();
  const result = await runDriver('broken-driver.js', base, ['--start-server'], {}, 10000);
  t.notOk(result.killed, 'the run ends');
  t.equal(result.code, 1, 'exits 1');
  t.matchString(result.stderr, /cleanup failed/, 'says why');
  t.notOk(await isUp(parse(result.stdout).server), 'and stops its server');
});

test('a server that cannot start fails the run with its reason', {timeout: 30000}, async t => {
  const {base, close} = await startServer(http.createServer(otherProject));
  await close();
  const result = await runDriver('listing-driver.js', base, ['--start-server'], {
    TAPE6_PROTOCOL: 'h3'
  });
  t.equal(result.code, 1, 'exits 1');
  t.matchString(result.stderr, /unsupported protocol: h3/, 'says why');
  t.notOk(/FILES/.test(result.stdout), 'runs nothing');
});
