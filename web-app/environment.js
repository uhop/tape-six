// the first that fits: most browsers also name those they descend from
const browsers = [
  ['Edge', /\bEdg(?:e|A|iOS)?\/(\d+)/],
  ['Opera', /\bOPR\/(\d+)/],
  ['Samsung Internet', /\bSamsungBrowser\/(\d+)/],
  ['Firefox', /\b(?:Firefox|FxiOS)\/(\d+)/],
  ['Chrome', /\b(?:HeadlessChrome|Chrome|CriOS)\/(\d+)/],
  ['Epiphany', /\bEpiphany\/(\d+)/],
  ['Safari', /\bVersion\/(\d+(?:\.\d+)?).*\bSafari\//]
];

const systems = [
  ['iPadOS', /\biPad\b/],
  ['iOS', /\b(?:iPhone|iPod)\b/],
  ['Android', /\bAndroid\b/],
  ['Windows', /\bWindows\b/],
  ['ChromeOS', /\bCrOS\b/],
  ['macOS', /\bMacintosh\b/],
  ['Linux', /\bLinux\b/]
];

/** The browser and its system, as `navigator` tells them. */
export const describeBrowser = ({userAgent, maxTouchPoints}) => {
  const [browser, version = ''] = browsers
      .map(([name, re]) => [name, re.exec(userAgent)?.[1]])
      .find(([, version]) => version) || ['Browser'],
    [system] = systems.find(([, re]) => re.test(userAgent)) || ['unknown'];
  return {
    // Safari is Apple's: elsewhere its version belongs to another browser on WebKit
    name: browser === 'Safari' && system === 'Linux' ? 'WebKit' : browser,
    version,
    // an iPad asks for desktop pages as a Mac, and no Mac has a touch screen
    system: system === 'macOS' && maxTouchPoints > 1 ? 'iPadOS' : system
  };
};

/** The name of an environment in an address: `firefox-linux`. */
export const getSlug = ({name, system}) =>
  (name + '-' + system)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
