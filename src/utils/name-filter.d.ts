import type {State} from '../State.js';
import type {OutputReporter} from '../test.js';

/** A top-level test that waits to run. */
export interface RegisteredTest {
  options: {name: string; [key: string]: any};
  deferred?: {resolve: (state: State | null | undefined) => void};
}

/** Keep the tests whose names hold `filter`, and resolve the promises of the others with `state`. */
export const selectTests: <T extends RegisteredTest>(
  tests: T[],
  filter: string,
  state: State | null | undefined
) => T[];

/**
 * Report how many tests a filter matched, and fail a run in which it matched none. Does nothing
 * for an empty `filter`.
 */
export const reportFilter: (
  reporter: OutputReporter,
  filter: string,
  counts: {matched: number; registered: number},
  isStopped?: boolean
) => void;
