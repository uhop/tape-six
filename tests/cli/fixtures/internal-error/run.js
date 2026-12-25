// Runs a runner bin whose reporter throws on the event that ends the run.
import process from 'node:process';

import TapReporter from '../../../../src/reporters/TapReporter.js';

const {report} = TapReporter.prototype;
TapReporter.prototype.report = function (event, ...args) {
  if (event.type === 'end' && !event.test && !event.name) throw new Error('broken reporter');
  return report.call(this, event, ...args);
};

await import(new URL('../../../../' + process.env.RUNNER_BIN, import.meta.url));
