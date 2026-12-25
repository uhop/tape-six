import test from '../index.js';

// tape-six waits on requestIdleCallback between batches of tests, where the browser has it.
// The fake stays on purpose: this file must end all the same.
test(
  'a test leaves requestIdleCallback faked',
  {skip: typeof requestIdleCallback != 'function'},
  t => {
    globalThis.requestIdleCallback = () => 0;
    t.equal(requestIdleCallback(), 0, 'faked');
  }
);
