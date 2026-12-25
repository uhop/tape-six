import {TestWorker} from '../../../../web-app/TestWorker.js';

window.runFiles = (files, options) =>
  new Promise(resolve => {
    const events = [],
      worker = new TestWorker({report: event => events.push(event)}, 1, options);
    worker.done = () => resolve(events);
    worker.execute(files);
  });
