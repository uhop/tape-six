// A driver bin whose cleanup fails with something still open, as a browser would be.
import {runDriverCli} from '../../../../src/driver/cli.js';

class BrokenWorker {
  constructor(_reporter, _parallel, {serverUrl}) {
    this.serverUrl = serverUrl;
  }
  execute() {
    console.log('SERVER ' + this.serverUrl);
    setTimeout(() => {}, 30_000);
    this.done();
  }
  async cleanup() {
    throw new Error('cleanup failed');
  }
}

runDriverCli({
  packageUrl: import.meta.url,
  commandName: 'broken-driver',
  description: 'a driver that fails inside',
  supportedBrowsers: ['fake'],
  TestWorker: BrokenWorker
}).catch(error => console.error('ERROR:', error));
