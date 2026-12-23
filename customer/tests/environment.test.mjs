import test from 'node:test';
import assert from 'node:assert/strict';
import { OS, BROWSERS, DEVICES, detectEnvironment, ENVIRONMENT_STORAGE_KEY, readEnvironmentPreferences, normalizeEnvironment, resolveEnvironment } from '../environment.mjs';
import { createBrowserSession, activeBrowserTab, navigateBrowser, browserHistoryStep, addBrowserTab, closeBrowserTab, normalizeBookmarks, resolveLocalAddress } from '../environment-browser.mjs';
import { makeWorkstationHelpContext } from '../workstation.js';
import { createHelpState } from '../help-data.mjs';

test('detects OS and browser families without claiming Windows 10/11 certainty', () => {
  const cases = [
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36 Edg/130.0', 'windows', 'edge', 'desktop'],
    ['Mozilla/5.0 (Windows NT 5.1) MSIE 8.0', 'windows-xp', 'ie', 'desktop'],
    ['Mozilla/5.0 (Windows NT 6.1) Chrome/90.0 Safari/537.36', 'windows-7', 'chrome', 'desktop'],
    ['Mozilla/5.0 (Windows NT 6.3) Firefox/130.0', 'windows-8', 'firefox', 'desktop'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Version/17.0 Safari/605.1', 'macos', 'safari', 'desktop'],
    ['Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile Safari/537.36', 'android', 'chrome', 'phone'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) FxiOS/130.0 Mobile Safari/605.1', 'ios', 'firefox', 'phone'],
    ['Mozilla/5.0 (X11; CrOS x86_64) Chrome/130.0 Safari/537.36', 'chromeos', 'chrome', 'desktop'],
    ['Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0 OPR/115.0', 'linux', 'opera', 'desktop'],
    ['Unknown device', 'unknown', 'unknown', 'unknown'],
  ];
  for (const [userAgent, os, browser, device] of cases) {
    const detected = detectEnvironment({ userAgent }, { timeZone: 'America/Denver', locale: 'en-US' });
    assert.deepEqual([detected.os, detected.browser, detected.device], [os, browser, device]);
    assert.equal(detected.timeZone, 'America/Denver');
  }
  const iPad = detectEnvironment({ userAgent: 'Mozilla/5.0 (Macintosh) Version/17 Safari/605.1', platform: 'MacIntel', maxTouchPoints: 5 });
  assert.equal(iPad.os, 'ipados'); assert.equal(iPad.device, 'tablet');
});

test('client hints distinguish browsers while manual appearances always win', () => {
  const detected = detectEnvironment({ userAgent: 'Chrome/130.0', userAgentData: { platform: 'Windows', brands: [{ brand: 'Chromium' }, { brand: 'Microsoft Edge' }] } });
  assert.equal(detected.browser, 'edge');
  const result = resolveEnvironment({ os: 'windows-xp', browser: 'ie', device: 'laptop' }, detected);
  assert.equal(result.os, 'windows-xp'); assert.equal(result.browser, 'ie'); assert.equal(result.device, 'laptop');
  assert.deepEqual(result.automatic, { os: false, browser: false, device: false });
});

test('welcome and workstation use XP only when no usable appearance was saved', () => {
  const read = value => readEnvironmentPreferences({localStorage:{getItem(key){
    assert.equal(key, ENVIRONMENT_STORAGE_KEY);
    return value;
  }}});
  for (const value of [null,'bad-json','null','[]','42']) assert.equal(read(value).os,'windows-xp');
  assert.equal(readEnvironmentPreferences({get localStorage(){ throw Error('blocked'); }}).os,'windows-xp');
  assert.equal(read('{"os":"windows-11"}').os,'windows-11');
  const detected={os:'linux',browser:'firefox',device:'desktop'};
  assert.equal(resolveEnvironment(read(null),detected).os,'windows-xp');
  assert.equal(resolveEnvironment(read('{"os":"auto"}'),detected).os,'linux');
});

test('saved appearances cannot escape the supported choices or retain invalid zones', () => {
  for (const value of [null, [], 'windows', { os: '__proto__', browser: 'constructor', device: 'wrong', timeZone: 'Not/AZone', regionMode: 'unknown' }]) {
    const saved = normalizeEnvironment(value);
    assert.equal(saved.os, 'auto'); assert.equal(saved.browser, 'auto'); assert.equal(saved.device, 'auto');
    assert.equal(saved.timeZone, '');
  }
  const source = { os: 'windows-11', browser: 'brave', device: 'phone', regionMode: 'manual', region: '  Colorado\u0000  ', timeZone: 'America/Denver' };
  const settings = normalizeEnvironment(source); assert.equal(settings.region, 'Colorado');
  for (const os of Object.keys(OS)) assert.equal(resolveEnvironment({ ...settings, os }).os, os);
  for (const browser of Object.keys(BROWSERS)) assert.equal(resolveEnvironment({ ...settings, browser }).browser, browser);
  for (const device of Object.keys(DEVICES)) assert.equal(resolveEnvironment({ ...settings, device }).device, device);
});

test('regional off removes all displayed regional context without changing appearance', () => {
  const result = resolveEnvironment({ os: 'macos', browser: 'safari', regionMode: 'off' }, { timeZone: 'America/Denver', locale: 'en-US' });
  assert.equal(result.os, 'macos'); assert.equal(result.timeZone, ''); assert.equal(result.region, ''); assert.equal(result.locale, '');
  const manual = resolveEnvironment({ regionMode: 'manual', region: 'Kyoto', timeZone: 'Asia/Tokyo' }, { timeZone: 'America/Denver', locale: 'en-US' });
  assert.equal(manual.timeZone, 'Asia/Tokyo'); assert.equal(manual.region, 'Kyoto');
});

test('local browser distinguishes internal navigation, help searches and explicit external links', () => {
  assert.equal(resolveLocalAddress('inta://printer').page, 'printer');
  assert.equal(resolveLocalAddress('HOME').address, 'inta://home');
  assert.equal(resolveLocalAddress('My printer will not print').kind, 'search');
  assert.equal(resolveLocalAddress('example.com/help').url, 'https://example.com/help');
  assert.equal(resolveLocalAddress('https://example.com/?q=a&b=c').kind, 'external');
  for (const address of ['javascript:alert(1)', 'data:text/html,test', 'file:///etc/passwd', 'inta://unknown', 'https://user:password@example.com', 'https://']) assert.equal(resolveLocalAddress(address).kind, 'invalid', address);
});

test('back, forward and new navigation preserve each tab independently and drop forward history', () => {
  let session = createBrowserSession();
  session = navigateBrowser(session, 'inta://printer').session;
  session = navigateBrowser(session, 'inta://help').session;
  session = browserHistoryStep(session, -1);
  assert.equal(activeBrowserTab(session).history[activeBrowserTab(session).index], 'inta://printer');
  session = navigateBrowser(session, 'inta://notifications').session;
  assert.deepEqual(activeBrowserTab(session).history, ['inta://home', 'inta://printer', 'inta://notifications']);
  session = addBrowserTab(session, 'inta://downloads');
  const second = session.active; session = navigateBrowser(session, 'inta://bookmarks').session;
  session = { ...session, active: 1 };
  assert.equal(activeBrowserTab(session).history.at(-1), 'inta://notifications');
  session = closeBrowserTab(session, 1);
  assert.equal(session.active, second); assert.equal(session.tabs.length, 1);
  const visits = session.visits;
  assert.equal(closeBrowserTab(session, 1), session);
  session = closeBrowserTab(session, second);
  assert.equal(session.tabs.length, 1); assert.deepEqual(activeBrowserTab(session).history, ['inta://home']);
  assert.deepEqual(session.visits, visits);
});

test('revisiting the current virtual address keeps Back and Forward intact', () => {
  const home = createBrowserSession();
  const repeatedHome = navigateBrowser(home, '  HOME  ').session;
  assert.deepEqual(activeBrowserTab(repeatedHome), activeBrowserTab(home));
  assert.deepEqual(repeatedHome.visits, ['inta://home']);

  let session = navigateBrowser(home, 'inta://help').session;
  session = navigateBrowser(session, 'inta://printer').session;
  const backed = browserHistoryStep(session, -1);
  const repeated = navigateBrowser(backed, ' INTA://HELP ').session;
  assert.deepEqual(activeBrowserTab(repeated), activeBrowserTab(backed));
  assert.deepEqual(repeated.visits, ['inta://help', 'inta://printer']);
  assert.equal(activeBrowserTab(browserHistoryStep(repeated, 1)).index, 2);

  const branch = navigateBrowser(repeated, 'inta://settings').session;
  assert.deepEqual(activeBrowserTab(branch).history, ['inta://home', 'inta://help', 'inta://settings']);
});

test('tabs, navigation, history and stored bookmarks remain bounded and reject unsafe input', () => {
  let session = createBrowserSession();
  for (let i = 0; i < 20; i++) session = addBrowserTab(session);
  assert.equal(session.tabs.length, 8);
  for (let i = 0; i < 120; i++) session = navigateBrowser(session, `help with printer ${i}`).session;
  assert.equal(activeBrowserTab(session).history.length, 30); assert.equal(session.visits.length, 40);
  const previous = session;
  session = navigateBrowser(session, 'javascript:alert(1)').session;
  assert.equal(session, previous);
  const bookmarks = normalizeBookmarks(['inta://printer', 'inta://printer', 'javascript:alert(1)', 'file:///secret', { bad: true }, 'https://example.com']);
  assert.deepEqual(bookmarks, ['inta://printer', 'https://example.com/']);
  assert.equal(normalizeBookmarks(Array.from({ length: 100 }, (_, i) => `https://example.com/${i}`)).length, 40);
});

test('blank stored bookmarks do not create an implicit Home bookmark', () => {
  assert.deepEqual(normalizeBookmarks(['', ' \t\n ']), []);
  assert.deepEqual(normalizeBookmarks(['', 'inta://printer', ' \t ', 'example.invalid', 'inta://printer', 'inta://home']),
    ['inta://printer', 'https://example.invalid/', 'inta://home']);
  assert.deepEqual(normalizeBookmarks(['inta://home']), ['inta://home']);
  const session = navigateBrowser(createBrowserSession(), 'inta://printer').session;
  const cleared = navigateBrowser(session, ' \t ');
  assert.equal(cleared.destination.address, 'inta://home');
  assert.equal(activeBrowserTab(cleared.session).history.at(-1), 'inta://home');
});

test('virtual browser help uses the real guide classifier instead of forcing the generic guide', () => {
  for (const [message, category, step] of [
    ['I cannot connect to Wi-Fi', 'wifi', 'wifi-scope'],
    ['My computer is running slowly', 'performance', 'resource-observe'],
    ['Unwanted website notifications and pop-up spam', 'popup', 'notification'],
  ]) {
    const handoff = makeWorkstationHelpContext({ topic: 'general', message });
    const state = createHelpState(handoff);
    assert.equal(state.context.category, category, message);
    assert.ok(state.guide.steps.some(item => item.id === step), `${message} has its specific procedure`);
    assert.equal(state.context.model, '', 'a browser name must not become a hardware model');
    assert.notEqual(state.guide.title, 'Start with what you wanted to do.');
  }
  const practice = createHelpState(makeWorkstationHelpContext({ topic: 'general', message: 'Unwanted website notifications and pop-up spam', browser: 'firefox' }));
  assert.equal(practice.context.browser, 'firefox');
  assert.ok(practice.guide.steps.some(step => step.sources.includes('firefoxNotifications')));
  const typed = createHelpState(makeWorkstationHelpContext({ topic: 'general', message: 'Firefox notifications on my Mac' }));
  assert.equal(typed.context.browser, 'firefox'); assert.equal(typed.context.os, 'macos');
  const printer = createHelpState(makeWorkstationHelpContext({ topic: 'printer', message: 'My printer says offline', model: 'Brother HL-L2350DW' }));
  assert.equal(printer.context.category, 'printer'); assert.equal(printer.context.model, 'Brother HL-L2350DW');
});
