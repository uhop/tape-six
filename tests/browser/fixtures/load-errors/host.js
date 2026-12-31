import {TestWorker} from '../../../../web-app/TestWorker.js';

window.runFiles = (files, {par = 1, ...options} = {}) =>
  new Promise(resolve => {
    const events = [],
      worker = new TestWorker({report: event => events.push(event)}, par, options);
    worker.done = () => resolve(events);
    worker.execute(files);
  });
