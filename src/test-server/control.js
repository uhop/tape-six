import {promises as fsp} from 'node:fs';
import path from 'node:path';
import process from 'node:process';

import {
  FileListError,
  getConfig,
  listFiles,
  resolvePatterns,
  resolveTests,
  runtime
} from '../utils/config.js';

const toPosix = files =>
  path.sep === path.win32.sep
    ? files.map(f => f.replaceAll(path.win32.sep, path.posix.sep))
    : files;

const readOnly = handler => request =>
  request.method == 'GET' || request.method == 'HEAD'
    ? handler(request)
    : new Response(null, {status: 405, headers: {allow: 'GET, HEAD'}});

const respondWithFiles = async answer => {
  try {
    return Response.json(await answer);
  } catch (error) {
    if (!(error instanceof FileListError)) throw error;
    return Response.json({error: {message: error.message}}, {status: 400});
  }
};

const getProjectName = async rootFolder => {
  try {
    const {name} = JSON.parse(await fsp.readFile(path.join(rootFolder, 'package.json')));
    if (name) return name;
  } catch {
    // a project needs no package.json
  }
  return path.basename(rootFolder);
};

const describeSide = async (rootFolder, type) => {
  const {files, groups, problem} = await listFiles(rootFolder, type);
  for (const name in groups) groups[name] = toPosix(groups[name]);
  return {files: toPosix(files), groups, problem};
};

const systems = {darwin: 'macOS', linux: 'Linux', win32: 'Windows'};

// `server` is there when the page can run tests on it
const describeProject = async (rootFolder, {canRun, canStore}) => ({
  project: await getProjectName(rootFolder),
  canStore,
  browser: await describeSide(rootFolder, 'browser'),
  server: canRun
    ? {
        runtime: runtime.name[0].toUpperCase() + runtime.name.slice(1),
        version: process.versions[runtime.name],
        system: systems[process.platform] || process.platform,
        ...(await describeSide(rootFolder, runtime.name))
      }
    : undefined
});

export const createControl = ({
  rootFolder,
  registry,
  remotePlugins = true,
  runs = null,
  results = null
}) => {
  const endpoints = new Map([
    [
      '/--files',
      readOnly(async () =>
        Response.json(
          await describeProject(rootFolder, {canRun: Boolean(runs), canStore: Boolean(results)})
        )
      )
    ],
    [
      '/--tests',
      readOnly(() => respondWithFiles(resolveTests(rootFolder, 'browser').then(toPosix)))
    ],
    [
      '/--patterns',
      readOnly(request => {
        const query = new URL(request.url).searchParams,
          type = query.get('on') === 'server' ? runtime.name : 'browser';
        return respondWithFiles(resolvePatterns(rootFolder, query.getAll('q'), type).then(toPosix));
      })
    ],
    [
      '/--importmap',
      readOnly(async () => {
        const cfg = await getConfig(rootFolder);
        return Response.json(cfg.importmap || {imports: {}});
      })
    ]
  ]);

  if (runs) endpoints.set('/--run', runs.start);
  if (results) {
    endpoints.set(
      '/--code',
      readOnly(async () => Response.json({code: await results.getCode()}))
    );
  }

  const pluginsEndpoint = async request => {
    const method = request.method,
      pathname = new URL(request.url).pathname,
      rest =
        pathname.length > '/--plugins/'.length
          ? decodeURIComponent(pathname.substring('/--plugins/'.length))
          : '';
    if (method == 'GET' || method == 'HEAD') {
      if (!rest) return Response.json(registry.list());
      const entry = registry.list().find(plugin => plugin.name === rest);
      return entry
        ? Response.json(entry)
        : new Response('unknown plugin: ' + rest + '\n', {status: 404});
    }
    if (!remotePlugins)
      return new Response('remote plugin registration is disabled (--no-remote-plugins)\n', {
        status: 403
      });
    if (method == 'PUT' && !rest) {
      let spec;
      try {
        spec = await request.json();
      } catch {
        return new Response('the body must be valid JSON\n', {status: 400});
      }
      if (!spec || typeof spec != 'object' || typeof spec.module != 'string')
        return new Response(
          'the body must be {"module": "path", "options?": {}, "name?": "..."}\n',
          {
            status: 400
          }
        );
      try {
        return Response.json(await registry.register(spec, {source: 'dynamic', remote: true}));
      } catch (error) {
        const status = error && error.code === 'TAPE6_PLUGIN_OUTSIDE_ROOT' ? 403 : 400;
        return new Response(String((error && error.message) || error) + '\n', {status});
      }
    }
    if (method == 'DELETE' && rest) {
      return (await registry.deregister(rest))
        ? new Response(null, {status: 204})
        : new Response('unknown plugin: ' + rest + '\n', {status: 404});
    }
    return new Response(null, {status: 405, headers: {allow: 'GET, HEAD, PUT, DELETE'}});
  };

  return {
    match: pathname => {
      const endpoint = endpoints.get(pathname);
      if (endpoint) return endpoint;
      if (results && (pathname == '/--results' || pathname.startsWith('/--results/')))
        return results.handle;
      if (pathname == '/--plugins' || pathname.startsWith('/--plugins/')) return pluginsEndpoint;
      return null;
    }
  };
};
