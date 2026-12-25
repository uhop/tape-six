// stuck before its first test; the timer holds its process open, and ends an orphan
setTimeout(() => {}, 30_000);
await new Promise(() => {});
