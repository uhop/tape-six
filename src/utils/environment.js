import os from 'node:os';
import process from 'node:process';

import {runtime} from './config.js';
import {formatSlug} from './formatters.js';

const systems = {darwin: 'macOS', linux: 'Linux', win32: 'Windows'};

const describeComputer = () => {
  const cpus = os.cpus(),
    lines = [os.type() + ' ' + os.release()];
  if (cpus.length) lines.push(`${cpus[0].model.trim()}, ${cpus.length} threads`);
  lines.push(Math.round(os.totalmem() / 2 ** 30) + ' GB of memory');
  return lines.join('\n');
};

/**
 * This runtime and its computer. `id` names them in an address, with the major version alone, so an
 * update takes the place of the version before it; `about` is a text for a person.
 */
export const describeEnvironment = () => {
  const name = runtime.name[0].toUpperCase() + runtime.name.slice(1),
    version = process.versions[runtime.name],
    system = systems[process.platform] || process.platform,
    {arch} = process,
    // some systems add the network's name
    host = os.hostname().replace(/\..*$/, '');
  return {
    id: formatSlug(name, version.replace(/\..*$/, ''), system, arch, host),
    name,
    version,
    system,
    arch,
    host,
    about: describeComputer()
  };
};

export default describeEnvironment;
