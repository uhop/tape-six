// A driver bin whose worker prints its server and its files, then finishes: no browser.
import {runDriverCli} from '../../../../src/driver/cli.js';

class ListingWorker {
  constructor(_reporter, _parallel, {serverUrl}) {
    this.serverUrl = serverUrl;
  }
  execute(files) {
    console.log('SERVER ' + this.serverUrl);
    console.log('FILES ' + files.join(' '));
    this.done();
  }
  async cleanup() {}
}

runDriverCli({
  packageUrl: import.meta.url,
  commandName: 'listing-driver',
  description: 'a driver that lists its files',
  supportedBrowsers: ['fake'],
  TestWorker: ListingWorker
});
