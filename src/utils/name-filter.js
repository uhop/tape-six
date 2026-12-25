// @ts-self-types="./name-filter.d.ts"

/** The tests whose names hold the text. The others are settled, since a file can await them. */
export const selectTests = (tests, filter, state) =>
  tests.filter(({options, deferred}) => {
    if (options.name.includes(filter)) return true;
    deferred?.resolve(state);
    return false;
  });

/** Says that a run was partial, so that it can't pass for a full one, and fails it when no name matched. */
export const reportFilter = (reporter, filter, {matched, registered}, isStopped = false) => {
  if (!filter) return;
  // a run that stopped or failed can have missed the test: it has a failure of its own
  if (!matched && !isStopped && !reporter.state.failed) {
    reporter.report(
      {
        type: 'assert',
        name: `No test matches "${filter}"`,
        test: 0,
        operator: 'error',
        fail: true
      },
      true
    );
  }
  reporter.report(
    {
      type: 'comment',
      name: `filter "${filter}": ${matched} of ${registered} tests matched`,
      test: 0,
      always: true
    },
    true
  );
};
