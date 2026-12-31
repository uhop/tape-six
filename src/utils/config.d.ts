import type {OutputReporter} from '../test.js';

/** Print `<commandName> <version>` (version read from package.json). */
export const printVersion: (commandName: string) => void;

/** Print the standard `--help` header, usage line, and an aligned option table. */
export const printHelp: (
  commandName: string,
  description: string,
  usage: string,
  options?: [flag: string, description: string][]
) => void;

/** Print the flag legend (uppercase = on, lowercase = off). */
export const printFlagOptions: () => void;

/** A list of files names something that isn't there; the message has a line for each mistake. */
export class FileListError extends Error {
  /** Pairs of an entry and what is wrong with it. */
  constructor(problems: Iterable<[entry: string, note: string]>);
}

/** The `name` of the project's `package.json`, or else its folder's. */
export const getProjectName: (rootFolder: string) => Promise<string>;

/**
 * Resolve a list of files, folders, glob patterns, and `@name` groups to files under
 * `rootFolder`, as paths relative to it. A `!`-prefixed entry excludes files accumulated so
 * far — order matters; a list that starts with one starts from the usual files of `type`
 * (default: the current runtime). Throws a `FileListError` for a named file or group that
 * doesn't exist.
 */
export const resolvePatterns: (
  rootFolder: string,
  patterns: string[],
  type?: string
) => Promise<string[]>;

/**
 * The `tape6.server` section — core-owned (`src/test-server.js` reads it);
 * declared so driver siblings read it cast-free. Still a user-authored bag,
 * hence the open index.
 */
export interface Tape6ServerConfig {
  protocol?: 'h1' | 'h2';
  plugins?: (string | {module: string; name?: string; prefix?: string})[];
  remotePlugins?: boolean;
  webAppPath?: string;
  cert?: string;
  key?: string;
  [key: string]: any;
}

/**
 * The `tape6` config bag: named groups of patterns, plus the importmap and the server's section.
 * `tests`, `cli`, `browser`, and the runtimes' names are the groups a run uses by default.
 */
export interface Tape6Config {
  tests?: string | string[];
  cli?: string | string[];
  browser?: string | string[];
  importmap?: {imports: Record<string, string>};
  server?: Tape6ServerConfig;
  [key: string]: any;
}

/** Read `tape6.json`, else `package.json#tape6`, else the default patterns. */
export const getConfig: (
  rootFolder: string,
  traceFn?: (msg: string) => void
) => Promise<Tape6Config>;

/** Resolve the file list for `type` (an environment-named test set + `cli` + `tests`). */
export const resolveTests: (
  rootFolder: string,
  type: string,
  traceFn?: (msg: string) => void
) => Promise<string[]>;

/**
 * The usual files of `type`, and the groups that a run of it can name, `@dom`, each with its files.
 * The groups of the other runtimes are left out, and a group whose list is wrong has no files.
 * `problem` says what is wrong with the list of the usual files.
 */
export const listFiles: (
  rootFolder: string,
  type?: string
) => Promise<{files: string[]; groups: Record<string, string[]>; problem?: string}>;

export type RuntimeName = 'node' | 'bun' | 'deno' | 'browser' | 'unknown';

/** The detected runtime and its env-var accessor (returns `undefined` in browsers). */
export const runtime: {name: RuntimeName; getEnvVar: (name: string) => string | undefined};

export type ReporterType = 'jsonl' | 'min' | 'tap' | 'tty';

export const reporterFileNames: Record<ReporterType, string>;

/** Reporter selected by `TAPE6_JSONL` / `TAPE6_MIN` / `TAPE6_TAP`; `null` in browsers. */
export const getReporterType: () => ReporterType | null;
export const getReporterFileName: (type?: ReporterType | null) => string;

/** Applied to a file that has loaded without registering a test. */
export const DEFAULT_START_TIMEOUT: number;
export const DEFAULT_GRACE_TIMEOUT: number;

/** How long a file has to start its first test (`TAPE6_WORKER_START_TIMEOUT`) in ms; 30 s by default. */
export const getStartLimit: () => number;
/** The same setting for a file that has loaded without registering a test; 5 s by default. */
export const getTimeoutValue: () => number;
/** Cooperative-drain window before force-kill (`TAPE6_GRACE_TIMEOUT`) in ms. */
export const getGraceTimeout: () => number;
/**
 * Optional wall-clock budget per file, counted from its first report (`TAPE6_WORKER_TIMEOUT`), in
 * ms; 0 = off.
 */
export const getWorkerTimeout: () => number;

/** Single-letter flag → option name (`f` → `failureOnly`, ...). */
export const flagNames: Record<string, string>;

export interface ArgOption {
  aliases?: string[];
  initialValue?: string | null;
  isValueRequired?: boolean;
  /** Custom handler; mutate `flags` directly. */
  fn?: (flags: Record<string, any>, name: string, value: string) => void;
}

/** A bare function is shorthand for `{fn, isValueRequired: true}`. */
export type ArgOptions = Record<
  string,
  ArgOption | ((flags: Record<string, any>, name: string, value: string) => void)
>;

/** Parse CLI args into files + flag values. CLI-only: in a browser returns an empty array. */
export const processArgs: (argOptions: ArgOptions) => {
  files: string[];
  flags: Record<string, any>;
};

export interface RunnerFlags {
  /** The raw flag string, uppercase = on, lowercase = off. */
  flags: string;
  failureOnly?: boolean;
  showTime?: boolean;
  showBanner?: boolean;
  showData?: boolean;
  failOnce?: boolean;
  showStack?: boolean;
  showLog?: boolean;
  showAssertNumber?: boolean;
  monochrome?: boolean;
  useJsonL?: boolean;
  noConsoleCapture?: boolean;
  hideStreams?: boolean;
  /** Consumed by the parent (`EventServer`) only; children ignore them. */
  graceTimeout?: number;
  startTimeout?: number;
  workerTimeout?: number;
  [key: string]: any;
}

export interface RunnerOptions {
  flags: RunnerFlags;
  parallel: number;
  files: string[];
  /** The text of `--filter` or `TAPE6_FILTER`, set for a runner that lists `--filter` in its options. */
  filter?: string;
  /** Raw parsed option values, keyed by canonical option name. */
  optionFlags: Record<string, any>;
}

/**
 * Parse standard runner options (`--flags` / `-f`, `--par` / `-p`, plus
 * `extraOptions`), fold in `TAPE6_*` env defaults, re-export `TAPE6_FLAGS`,
 * and resolve `parallel` to the available hardware when unset.
 */
export const getOptions: (extraOptions?: ArgOptions) => RunnerOptions;

/** Instantiate and install the environment-appropriate reporter if none is set. */
export const initReporter: (
  getReporter: () => OutputReporter | null,
  setReporter: (reporter: OutputReporter) => void,
  flags: RunnerFlags
) => Promise<void>;

/** Explicit `files` win; otherwise resolve the configured test sets for `type`. */
export const initFiles: (files: string[], rootFolder: string, type?: string) => Promise<string[]>;

/**
 * The text a run prints when no file matches: `headline`, the patterns `initFiles` used and
 * their source, and a hint for a pattern that arrived with its quotes.
 */
export const noFilesMessage: (
  files: string[],
  rootFolder: string,
  type?: string,
  headline?: string
) => Promise<string>;

/** Print the error that ended a run: a `FileListError` as its message, any other with its stack. */
export const printFatal: (error: unknown) => void;

/** Print the runtime / reporter / parallelism / flags / files banner. */
export const showInfo: (options: RunnerOptions, files?: string[] | null) => void;
