import process from 'node:process';
import {parentPort} from 'node:worker_threads';

import makeMessageHandler from '../worker-body.js';

parentPort.on(
  'message',
  makeMessageHandler(msg => parentPort.postMessage(msg), process.env.TAPE6_WORKER_START_TIMEOUT)
);
