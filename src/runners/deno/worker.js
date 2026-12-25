import makeMessageHandler from '../worker-body.js';

const handleMessage = makeMessageHandler(
  msg => postMessage(msg),
  Deno.env.get('TAPE6_WORKER_START_TIMEOUT')
);

addEventListener('message', event => handleMessage(event.data));
