// @ts-self-types="./bootstrap.d.ts"

// The in-page half of the browser-worker contract lives here: index.js talks
// back through __tape6_reporter / __tape6_error / __tape6_reportResults, and
// the iframe transport listens for the tape6-terminate message.

export const supportedTestFileRe = /\.(?:js|mjs|htm|html)$/i;

export const iframeId = id => 'test-iframe-' + id;

// Browsers stop the timers and the animation of a frame that is off the screen, so this one is in
// view, under the page. It is drawn small, for all of it to be in view in a narrow window too.
export const testFrameStyle =
  'position: fixed; top: 0; left: 0; width: 1280px; height: 720px; border: 0;' +
  'transform: scale(0.1); transform-origin: 0 0; z-index: -1; opacity: 0; pointer-events: none;';

export const terminateMessage = reason => ({type: 'tape6-terminate', reason});

export const htmlTestUrl = (fileName, {id, flags = ''} = {}) => {
  const search = new URLSearchParams({id, 'test-file-name': fileName});
  if (flags) search.set('flags', flags);
  return '/' + fileName + '?' + search.toString();
};

export const testPageSrcdoc = (fileName, {id, flags = '', importmap = null} = {}) =>
  '<!doctype html>' +
  '<html lang="en"><head>' +
  '<meta charset="utf-8" />' +
  (importmap ? '<script type="importmap">' + JSON.stringify(importmap) + '<\/script>' : '') +
  '<script type="module">' +
  'window.__tape6_id = ' +
  JSON.stringify(id) +
  ';' +
  'window.__tape6_testFileName = ' +
  JSON.stringify(fileName) +
  ';' +
  'window.__tape6_flags = ' +
  JSON.stringify(flags) +
  ';' +
  // the web UI defines these two; a driver hears the page by itself
  'addEventListener("error", event => window.parent.__tape6_pageError?.(' +
  JSON.stringify(id) +
  ', event));' +
  'window.parent.__tape6_pageConsole?.(' +
  JSON.stringify(id) +
  ', console);' +
  'const s = document.createElement("script");' +
  's.setAttribute("type", "module");' +
  's.src = "/' +
  fileName +
  '";' +
  's.onerror = () => window.parent.__tape6_error(' +
  JSON.stringify(id) +
  ', ' +
  JSON.stringify('Cannot load /' + fileName + ' or a module it imports') +
  ');' +
  'document.documentElement.appendChild(s);' +
  '<\/script>' +
  '</head><body></body></html>';
