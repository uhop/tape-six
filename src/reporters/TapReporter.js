import Reporter from './Reporter.js';
import {signature, getErrorChain} from '../State.js';
import yamlFormatter from '../utils/yamlFormatter.js';

const formatterOptions = {offset: 2};

const styles = {
  info: 'color: #44f; font-style: italic;',
  success: 'color: green;',
  failure: 'color: red;',
  summary: 'font-weight: bold;',
  'summary-info': 'font-weight: bold; color: #44f; font-style: italic;',
  'summary-success': 'font-weight: bold; color: green;',
  'summary-failure': 'font-weight: bold; color: red;',
  'summary-result-success':
    'font-weight: bold; color: white; background-color: green; padding: 0.5em 1em;',
  'summary-result-failure':
    'font-weight: bold; color: white; background-color: red; padding: 0.5em 1em;',
  'bail-out': 'color: white; background-color: red; font-weight: bold; padding: 0.5em 1em;',
  stdout: 'color: gray; font-style: italic;',
  stderr: 'color: darkred; font-style: italic;'
};

// a line break would start a TAP line of its own
const toOneLine = name => String(name).replace(/[\r\n]\s*/g, ' ');

const formatValue = value => {
  if (typeof value == 'string') return value;
  if (value && value[signature] === signature) {
    value = {...value};
    delete value[signature];
  }
  return JSON.stringify(value);
};

// expected/actual arrive pre-serialized; parse for the signature strip
const parseValue = text => {
  if (typeof text != 'string') return text;
  try {
    const value = JSON.parse(text);
    if (value && value[signature] === signature) delete value[signature];
    return value;
  } catch {
    return text;
  }
};

const formatSerialized = text => {
  const value = parseValue(text);
  return typeof value == 'string' ? JSON.stringify(value) : formatValue(value);
};

export class TapReporter extends Reporter {
  constructor({
    write,
    failOnce = false,
    useJson = false,
    // flat TAP output repeats nested/per-file ids — consumers need 1..N
    renumberAsserts = true,
    hasColors = true,
    originalConsole
  } = {}) {
    super({failOnce});
    this.console = originalConsole || console;
    // the style arg must not reach writeOut — it prints every argument
    this.write = write || (hasColors ? this.logger : text => this.writeOut(text));
    this.renumberAsserts = renumberAsserts;
    this.useJson = useJson;
    this.assertCounter = 0;
    this.opened = false;
  }
  logger(text, style) {
    const css = typeof style == 'string' && styles[style];
    if (css) {
      this.console.log('%c' + text, css);
    } else {
      this.console.log(text);
    }
  }
  open() {
    if (!this.opened) {
      this.write('TAP version 13');
      this.opened = true;
    }
  }
  report(event, suppressStopTest = false) {
    event = this.state?.preprocess(event) || event;
    let text;
    switch (event.type) {
      case 'test':
        event = this.onTest(event);
        this.open();
        event.name && this.write('# start: ' + toOneLine(event.name), 'info');
        break;
      case 'end':
        const theState = this.onEnd(event);
        event.name &&
          this.write(
            '# finish: ' + toOneLine(theState.name) + ' # time=' + event.diffTime.toFixed(3) + 'ms',
            'info'
          );
        if (this.depth) break;
        this.showSummary(theState, event.diffTime);
        break;
      case 'terminated':
        this.onTerminated(event);
        break;
      case 'comment':
        this.open();
        {
          const message = event.name || 'empty comment';
          for (const line of message.split(/\r?\n/)) {
            this.write('# ' + line);
          }
        }
        break;
      case 'console':
        this.open();
        switch (event.data?.method) {
          case 'log':
            for (const line of event.name.split(/\r?\n/)) {
              this.write('# log: ' + line, 'stdout');
            }
            break;
          case 'info':
            for (const line of event.name.split(/\r?\n/)) {
              this.write('# info: ' + line, 'stdout');
            }
            break;
          case 'warn':
            for (const line of event.name.split(/\r?\n/)) {
              this.write('# warn: ' + line, 'stdout');
            }
            break;
          case 'error':
            for (const line of event.name.split(/\r?\n/)) {
              this.write('# error: ' + line, 'stderr');
            }
            break;
          case 'assert':
            for (const line of event.name.split(/\r?\n/)) {
              this.write('# assert: ' + line, 'stdout');
            }
            break;
        }
        break;
      case 'stdout':
        this.open();
        for (const line of event.name.split(/\r?\n/)) {
          this.write('# stdout: ' + line, 'stdout');
        }
        break;
      case 'stderr':
        this.open();
        for (const line of event.name.split(/\r?\n/)) {
          this.write('# stderr: ' + line, 'stderr');
        }
        break;
      case 'bail-out':
        this.open();
        text = 'Bail out!';
        event.name && (text += ' ' + toOneLine(event.name));
        this.write(text, 'bail-out');
        break;
      case 'assert':
      case 'assertion-error':
        this.open();
        {
          const nameLines = event.name ? event.name.split(/\r?\n/g) : [];
          text =
            (event.fail ? 'not ok' : 'ok') +
            ' ' +
            (this.renumberAsserts ? ++this.assertCounter : event.id);
          if (event.skip) {
            text += ' # SKIP';
          } else if (event.todo) {
            text += ' # TODO';
          }
          nameLines[0] && (text += ' ' + nameLines[0]);
          text += ' # time=' + event.diffTime.toFixed(3) + 'ms';
          this.write(text, event.fail ? 'failure' : 'success');
          if (event.fail) {
            this.write('  ---', 'yaml');
            if (this.useJson) {
              this.write('  operator: ' + event.operator, 'yaml');
              this.write('  message:  ' + formatValue(nameLines), 'yaml');
              if (event.hasOwnProperty('expected')) {
                this.write('  expected: ' + formatSerialized(event.expected), 'yaml');
              }
              if (event.hasOwnProperty('actual')) {
                this.write('  actual:   ' + formatSerialized(event.actual), 'yaml');
              }
              event.at && this.write('  at: ' + event.at, 'yaml');
            } else {
              yamlFormatter(
                {operator: event.operator, message: nameLines},
                formatterOptions
              ).forEach(line => this.write(line, 'yaml'));
              yamlFormatter(
                {
                  expected: parseValue(event.expected),
                  actual: parseValue(event.actual)
                },
                formatterOptions
              ).forEach(line => this.write(line, 'yaml'));
              yamlFormatter({at: event.at}, formatterOptions).forEach(line =>
                this.write(line, 'yaml')
              );
            }
            if (Array.isArray(event.stackList) && event.stackList.length) {
              // quoted list, not a block scalar: prove's YAMLish reader has no |-
              this.write('  stack:', 'yaml');
              event.stackList.forEach(line =>
                this.write('    - ' + JSON.stringify('at ' + line), 'yaml')
              );
            }
            {
              const chain = getErrorChain(event.error !== undefined ? event.error : event.actual);
              if (chain) {
                if (chain.causes.length) {
                  this.write('  causes:', 'yaml');
                  chain.causes.forEach(cause =>
                    this.write('    - ' + JSON.stringify(cause), 'yaml')
                  );
                }
                if (chain.errors.length) {
                  this.write('  errors:', 'yaml');
                  chain.errors.forEach(member =>
                    this.write('    - ' + JSON.stringify(member), 'yaml')
                  );
                }
                // an engine whose frames we cannot parse yields an empty list, not null —
                // a bare header with no entries under it is not valid YAMLish
                if (chain.causeStack?.length) {
                  this.write('  causeStack:', 'yaml');
                  chain.causeStack.forEach(line =>
                    this.write('    - ' + JSON.stringify('at ' + line), 'yaml')
                  );
                }
              }
            }
            this.write('  ...', 'yaml');
          }
        }
        break;
    }
    this.state?.postprocess(event, suppressStopTest);
  }
  showSummary(state, diffTime) {
    const success = state.asserts - state.failed - state.skipped,
      // counts stay truthful — a bail-out fails no assertion — but the verdict
      // must not read `ok` on a run that was aborted
      failedRun = state.failed > 0 || state.bailedOut;
    this.write('1..' + state.asserts, 'summary');
    this.write('# tests ' + state.asserts, 'summary');
    state.skipped && this.write('# skip  ' + state.skipped, 'summary-info');
    success && this.write('# pass  ' + success, 'summary-success');
    state.failed && this.write('# fail  ' + state.failed, 'summary-failure');
    state.bailedOut && this.write('# bailed out', 'summary-failure');
    this.write(
      '# ' + (failedRun ? 'not ok' : 'ok'),
      failedRun ? 'summary-result-failure' : 'summary-result-success'
    );
    this.write('# time=' + diffTime.toFixed(3) + 'ms', 'summary-info');
  }
}

export default TapReporter;
