import makeMessageHandler from '../worker-body.js';

const handleMessage = makeMessageHandler(
  msg => postMessage(msg),
  Bun.env.TAPE6_WORKER_START_TIMEOUT
);

addEventListener('message', event => handleMessage(event.data));
