import test from '../../../../index.js';

await test('goes before', t => t.ok(true, 'the earlier test ran'));
test('comes after', t => t.ok(true, 'the later test ran'));
