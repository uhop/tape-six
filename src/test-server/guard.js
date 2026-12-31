import {isIP} from 'node:net';

// names that no site on the internet can have
const localSuffixes = ['.localhost', '.local', '.lan', '.internal', '.home.arpa'];

const getName = authority => {
  try {
    return new URL('http://' + authority).hostname.replace(/^\[|\]$|\.$/g, '');
  } catch {
    return '';
  }
};

/**
 * Tells whether a request came by a name of this server. A hostile site can point its own name at
 * this machine, and then its pages may read what the server answers.
 */
export const createHostGuard = (host, allowedHosts = []) => {
  const known = new Set([host, ...allowedHosts].map(getName).filter(name => name));
  return authority => {
    // a browser always sends it
    if (!authority) return true;
    const name = getName(authority);
    return (
      known.has(name) ||
      isIP(name) > 0 ||
      (name !== '' && !name.includes('.')) ||
      localSuffixes.some(suffix => name.endsWith(suffix))
    );
  };
};

/** Tells whether a page of another site sent the request. */
export const isForeign = request => {
  const origin = request.headers.get('origin');
  if (origin === null) return false;
  return origin.replace(/^https?:\/\//, '') !== new URL(request.url).host;
};
