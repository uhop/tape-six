import {writeFileSync} from 'node:fs';
import process from 'node:process';

process.on('SIGTERM', () => {
  writeFileSync(process.env.CLEANUP_MARKER, '');
  process.exit();
});

// it ends by itself, or a failed test would leave it behind
setTimeout(() => process.exit(), 30000);
await new Promise(() => {});
