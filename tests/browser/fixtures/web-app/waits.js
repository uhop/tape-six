import '../load-errors/report-to-parent.js';
import test from '../../../../index.js';

const count = (window.parent.__waits = (window.parent.__waits ?? 0) + 1);

test('waits for its signal from the second run on', async t => {
  t.pass('started');
  if (count === 1) return;
  await new Promise((_, reject) =>
    t.signal.addEventListener('abort', () => reject(t.signal.reason))
  );
});
