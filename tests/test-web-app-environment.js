import test from '../index.js';
import {describeBrowser} from '../web-app/environment.js';

const webkit = 'AppleWebKit/605.1.15 (KHTML, like Gecko)',
  blink = 'AppleWebKit/537.36 (KHTML, like Gecko)',
  mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
  windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
  linux = 'Mozilla/5.0 (X11; Linux x86_64)',
  iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)',
  android = 'Mozilla/5.0 (Linux; Android 10; K)';

test('a browser and its system', t => {
  const cases = [
    [`${linux} ${blink} Chrome/161.0.0.0 Safari/537.36`, 'Chrome 161 Linux'],
    [`${linux} ${blink} HeadlessChrome/161.0.8219.4 Safari/537.36`, 'Chrome 161 Linux'],
    [`${windows} ${blink} Chrome/161.0.0.0 Safari/537.36 Edg/161.0.0.0`, 'Edge 161 Windows'],
    [`${mac} ${blink} Chrome/160.0.0.0 Safari/537.36 OPR/126.0.0.0`, 'Opera 126 macOS'],
    [`${android} ${blink} Chrome/161.0.0.0 Mobile Safari/537.36`, 'Chrome 161 Android'],
    [
      `Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) ${blink} Chrome/161.0.0.0 Safari/537.36`,
      'Chrome 161 ChromeOS'
    ],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:162.0) Gecko/20100101 Firefox/162.0', 'Firefox 162 Linux'],
    [`${mac} ${webkit} Version/18.1 Safari/605.1.15`, 'Safari 18.1 macOS'],
    [`${mac} ${webkit} Version/18.1 Safari/605.1.15`, 'Safari 18.1 iPadOS', 5],
    [`${mac} ${webkit} CriOS/161 Version/11.1.1 Safari/605.1.15`, 'Chrome 161 iPadOS', 5],
    [`${iphone} ${webkit} Version/18.1 Mobile/15E148 Safari/604.1`, 'Safari 18.1 iOS', 5],
    [`${iphone} ${webkit} FxiOS/160.0 Mobile/15E148 Safari/605.1.15`, 'Firefox 160 iOS', 5],
    [`${linux} ${webkit} Version/26.0 Safari/605.1.15`, 'WebKit 26.0 Linux'],
    [`${linux} ${webkit} Version/16.0 Safari/605.1.15 Epiphany/605.1.15`, 'Epiphany 605 Linux'],
    ['curl/8.0', 'Browser  unknown']
  ];
  for (const [userAgent, expected, maxTouchPoints = 0] of cases) {
    const {name, version, system} = describeBrowser({userAgent, maxTouchPoints});
    t.equal(`${name} ${version} ${system}`, expected);
  }
});

test('the name of an environment in an address', t => {
  const getId = userAgent => describeBrowser({userAgent, maxTouchPoints: 0}).id;
  t.equal(
    getId('Mozilla/5.0 (X11; Linux x86_64; rv:162.0) Gecko/20100101 Firefox/162.0'),
    'firefox-linux'
  );
  t.equal(
    getId(`${android} ${blink} SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36`),
    'samsung-internet-android'
  );
});
