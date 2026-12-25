import process from 'node:process';

process.on('SIGTERM', () => {});

// it ends by itself, or a failed test would leave it behind
setTimeout(() => process.exit(), 30000);
await new Promise(() => {});
