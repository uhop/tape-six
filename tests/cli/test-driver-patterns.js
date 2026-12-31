import test from '../../index.js';
import {withServer} from '../../src/server.js';
import {withTestServer} from '../../src/test-server.js';

import {root} from './helpers/run-suite.js';
import {runDriver} from './helpers/run-driver.js';

// patterns that matched nothing fell back to the configured browser tests and ran them
test('the browser driver fails on patterns that match nothing', {timeout: 30000}, t =>
  withTestServer({rootFolder: root}, async base => {
    const none = await runDriver('fake-driver.js', base, ['tests/no-such-dir/test-*.html']);
    t.equal(none.code, 1, 'exits 1');
    t.matchString(none.stdout, /^No test files found on the server\.$/m, 'says so');
    t.matchString(
      none.stdout,
      /^Patterns from the command line:\r?\n {2}tests\/no-such-dir\/test-\*\.html$/m,
      'names the pattern and its source'
    );
    t.notOk(/WORKER REACHED/.test(none.stdout), 'does not run the configured tests instead');

    const configured = await runDriver('fake-driver.js', base, []);
    t.matchString(
      configured.stdout,
      /WORKER REACHED/,
      'with no patterns, runs the configured tests'
    );
  })
);

test('the browser driver says when the server stops answering', {timeout: 60000}, async t => {
  for (const path of ['/--tests', '/--importmap']) {
    // the first `/--tests` finds the server; a runtime can repeat a request that broke off
    let isFound = false;
    const handler = (req, res) => {
      if (req.url === path && (isFound || path !== '/--tests')) return res.socket.destroy();
      isFound = true;
      res.setHeader('content-type', 'application/json');
      res.end(req.url === '/--tests' ? '["tests/test-a.js"]' : '{}');
    };
    await withServer(handler, async base => {
      const {code, stdout, stderr} = await runDriver('fake-driver.js', base, []);
      t.equal(code, 1, path + ': exits 1');
      t.matchString(stderr, new RegExp('Error: no answer from \\S+' + path + ': '));
      t.notOk(/No test files found|WORKER REACHED/.test(stdout), path + ': and nothing else');
    });
  }
});
