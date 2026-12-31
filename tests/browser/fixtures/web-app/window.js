import test from '../../../../index.js';

const isSeen = node =>
  new Promise(resolve =>
    new IntersectionObserver(([{intersectionRatio}]) => resolve(intersectionRatio)).observe(node)
  );

test('a window like that of a page', {timeout: 5000}, async t => {
  t.deepEqual([innerWidth, innerHeight], [1280, 720]);
  const corner = document.createElement('div');
  corner.style = 'position: fixed; right: 0; bottom: 0; width: 20px; height: 20px';
  document.body.append(corner);
  t.equal(await isSeen(corner), 1, 'all of it is in view');
  await new Promise(resolve => requestAnimationFrame(resolve));
  t.pass('a frame is drawn');
});
