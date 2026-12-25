// blocks its thread before its first test, so no timer in it can fire; bounded, or an orphan spins
for (const end = Date.now() + 30_000; Date.now() < end;);
