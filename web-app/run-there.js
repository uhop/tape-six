const readEvents = async function* (body) {
  const reader = body.getReader(),
    decoder = new TextDecoder();
  let rest = '';
  for (;;) {
    const {done, value} = await reader.read();
    if (done) return;
    const lines = (rest + decoder.decode(value, {stream: true})).split(/\r?\n/);
    rest = lines.pop();
    for (const line of lines) yield JSON.parse(line);
  }
};

/**
 * Runs test files on the server's runtime, and hands their events to `onEvent` as they come.
 * Resolves to `true` when the run failed or was stopped, and rejects when the server refuses it;
 * `signal` stops it.
 */
export const runThere = async (files, {options, parallel, signal, onEvent}) => {
  let isEnded = false,
    hasFailed = true;
  try {
    const response = await fetch('/--run', {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({q: files, flags: options.flags, par: parallel ?? 0}),
      signal
    });
    if (!response.ok) {
      const {error} = await response.json();
      throw new Error(error.message, {cause: 'refused'});
    }
    for await (const event of readEvents(response.body)) {
      if (event.type === 'end' && !event.test && !event.name) {
        isEnded = true;
        hasFailed = event.fail;
      }
      onEvent(event);
    }
  } catch (error) {
    // a run that was stopped, or a server that went away, breaks the stream off
    if (error.cause === 'refused') throw error;
  }
  if (isEnded) return hasFailed;

  onEvent({type: 'terminated', test: 0});
  if (!signal.aborted) {
    const name = 'The run on the server broke off before its end';
    onEvent({type: 'assert', test: 0, name, operator: 'error', fail: true});
  }
  onEvent({type: 'end', test: 0, name: '', fail: true});
  return true;
};
