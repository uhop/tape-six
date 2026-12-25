import '../../../../index.js';

await Promise.resolve();
throw new Error('thrown after await');
