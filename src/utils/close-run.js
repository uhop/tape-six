/**
 * Reports the end of a run and tells whether it failed. By then the run's own scope must be the
 * only open one: a file that left another open has hidden its failures there, or took them along.
 */
export const closeRun = (reporter, isStopped) => {
  const {state} = reporter;
  if (!state || state.parent) {
    // brings the counts of the open scopes up to the run, or opens the run again
    reporter.report({type: state ? 'terminated' : 'test', test: 0, name: ''});
    reporter.report(
      {
        type: 'assert',
        name: 'The report of a test file broke off or got mixed up with another',
        test: 0,
        marker: new Error(),
        operator: 'error',
        fail: true
      },
      true
    );
  }
  // a stop is only ever raised by a failure or a bail-out: reporting a green run here would mean
  // that the failing event never reached the reporter
  const hasFailed = isStopped || reporter.state.failed > 0;
  reporter.report({type: 'end', test: 0, name: '', fail: hasFailed});
  return hasFailed;
};

export default closeRun;
