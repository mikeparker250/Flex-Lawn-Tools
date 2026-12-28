import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const sms = require('../api/lib/report-card-sms.js');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

const DASH_RE = /[-\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/;
const ASCII_RE = /^[\x0A\x20-\x7E]+$/;

const CLEAN = {
  customerName: 'Brook, K',
  phone: '4795550101',
  grassType: 'Bermuda',
  weedPressure: 'Clean',
  turfHealth: 'Thick and Healthy',
  insectInspection: 'Clear',
};

const PROBLEM = {
  customerName: 'Nguyen, Ana',
  phone: '(479) 555 0199',
  grassType: 'Tall Fescue',
  weedPressure: 'Heavy',
  turfHealth: 'Bare Spots Noted',
  insectInspection: 'Suspected Grub Activity (Follow Up Recommended)',
  note: 'Front yard thin near the drive — check later',
};

function assertNoRepeatedSummaries(message) {
  for (const summary of sms.REPEATED_SUMMARY_LINES) {
    assert.equal(message.includes(summary), false, summary);
  }
}

function assertSmsSafe(message) {
  assert.equal(DASH_RE.test(message), false, message);
  assert.equal(ASCII_RE.test(message), true, message);
  assert.equal(message.includes('Mike Parker'), false);
  assert.equal(message.includes('479-404-0800'), false);
  assert.match(message, /479\.404\.0800/);
  assert.match(message, /Flex Lawn Care/);
  assert.match(message, /Flex Pest Control/);
  assert.match(message, /Grass type:/);
  assert.match(message, /Weed pressure:/);
  assert.match(message, /Turf health:/);
  assert.match(message, /Insect inspection:/);
  assertNoRepeatedSummaries(message);
}

test('clean healthy lawn SMS keeps the 4 fields and omits repeated summary lines', () => {
  const formatted = sms.formatReportCardSms(CLEAN);
  assertSmsSafe(formatted.message);
  assert.match(formatted.message, /Hi K,/);
  assert.match(formatted.message, /Grass type: Bermuda/);
  assert.match(formatted.message, /Weed pressure: Clean/);
  assert.match(formatted.message, /Turf health: Thick and Healthy/);
  assert.match(formatted.message, /Insect inspection: Clear/);
  assert.equal(formatted.message.includes(sms.WEED_ACTION_LINE), false);
  assert.equal(formatted.message.includes(sms.BARE_WARM_ACTION_LINE), false);
  assert.equal(formatted.message.includes(sms.BARE_COOL_ACTION_LINE), false);
  assert.equal(formatted.message.includes(sms.GRUB_ACTION_LINE), false);
  assert.equal(formatted.charCount, formatted.message.length);
  assert.equal(formatted.fromLine, '479-404-0800');
  assert.equal(formatted.channel, 'crm_sms');
});

test('Tall Fescue problem lawn includes weed, cool bare spot, and grub action lines plus a sanitized note', () => {
  const formatted = sms.formatReportCardSms(PROBLEM);
  assertSmsSafe(formatted.message);
  assert.match(formatted.message, /Hi Ana,/);
  assert.match(formatted.message, /Grass type: Tall Fescue/);
  assert.match(formatted.message, /Weed pressure: Heavy/);
  assert.match(formatted.message, /Turf health: Bare Spots Noted/);
  assert.equal(formatted.message.includes(sms.WEED_ACTION_LINE), true);
  assert.equal(formatted.message.includes(sms.BARE_COOL_ACTION_LINE), true);
  assert.equal(formatted.message.includes(sms.BARE_WARM_ACTION_LINE), false);
  assert.equal(formatted.message.includes(sms.GRUB_ACTION_LINE), true);
  assert.match(formatted.message, /Note: Front yard thin near the drive check later/);
  assert.equal(formatted.message.includes('—'), false);
  assert.equal(formatted.toPhone, '4795550199');
});

test('weed action line appears for Light, Moderate, and Heavy, and not for Clean', () => {
  for (const weedPressure of ['Light', 'Moderate', 'Heavy']) {
    const formatted = sms.formatReportCardSms({ ...CLEAN, weedPressure });
    assertSmsSafe(formatted.message);
    assert.equal(formatted.message.includes(sms.WEED_ACTION_LINE), true, weedPressure);
  }
  const clean = sms.formatReportCardSms(CLEAN);
  assert.equal(clean.message.includes(sms.WEED_ACTION_LINE), false);
});

test('bare spot copy branches Bermuda and Zoysia vs Tall Fescue and default grasses', () => {
  for (const grassType of ['Bermuda', 'Zoysia']) {
    const formatted = sms.formatReportCardSms({
      ...CLEAN,
      grassType,
      turfHealth: 'Bare Spots Noted',
    });
    assertSmsSafe(formatted.message);
    assert.equal(formatted.message.includes(sms.BARE_WARM_ACTION_LINE), true, grassType);
    assert.equal(formatted.message.includes(sms.BARE_COOL_ACTION_LINE), false, grassType);
  }
  for (const grassType of ['Tall Fescue', 'Mixed Warm and Cool', 'Dormant or Not Sure']) {
    const formatted = sms.formatReportCardSms({
      ...CLEAN,
      grassType,
      turfHealth: 'Bare Spots Noted',
    });
    assertSmsSafe(formatted.message);
    assert.equal(formatted.message.includes(sms.BARE_COOL_ACTION_LINE), true, grassType);
    assert.equal(formatted.message.includes(sms.BARE_WARM_ACTION_LINE), false, grassType);
  }
});

test('suspected grub chip adds the grub quote line and other insect chips do not', () => {
  const suspected = sms.formatReportCardSms({
    ...CLEAN,
    insectInspection: 'Suspected Grub Activity (Follow Up Recommended)',
  });
  assertSmsSafe(suspected.message);
  assert.equal(suspected.message.includes(sms.GRUB_ACTION_LINE), true);

  for (const insectInspection of ['Clear', 'Minor Surface Insect Activity', 'Active Turf Pest Found (Office Follow Up)']) {
    const formatted = sms.formatReportCardSms({ ...CLEAN, insectInspection });
    assertSmsSafe(formatted.message);
    assert.equal(formatted.message.includes(sms.GRUB_ACTION_LINE), false, insectInspection);
  }
});

test('Bermuda light weeds and bare spots include weed and warm aeration lines only', () => {
  const formatted = sms.formatReportCardSms({
    customerName: 'Nguyen, Ana',
    phone: '4795550199',
    grassType: 'Bermuda',
    weedPressure: 'Light',
    turfHealth: 'Bare Spots Noted',
    insectInspection: 'Clear',
  });
  assertSmsSafe(formatted.message);
  assert.equal(formatted.message.includes(sms.WEED_ACTION_LINE), true);
  assert.equal(formatted.message.includes(sms.BARE_WARM_ACTION_LINE), true);
  assert.equal(formatted.message.includes(sms.BARE_COOL_ACTION_LINE), false);
  assert.equal(formatted.message.includes(sms.GRUB_ACTION_LINE), false);
});

test('every approved chip combination stays dash free and ASCII', () => {
  for (const grassType of sms.GRASS_TYPES) {
    for (const weedPressure of sms.WEED_PRESSURE) {
      for (const turfHealth of sms.TURF_HEALTH) {
        for (const insectInspection of sms.INSECT_INSPECTION) {
          const formatted = sms.formatReportCardSms({
            customerName: 'Pat Lee',
            phone: '4795550111',
            grassType,
            weedPressure,
            turfHealth,
            insectInspection,
            note: 'Watch shade on north side',
          });
          assertSmsSafe(formatted.message);
        }
      }
    }
  }
});

test('invalid chips and phones are rejected', () => {
  const bad = sms.validateReportCardInput({
    customerName: '',
    phone: '123',
    grassType: 'Kentucky Bluegrass',
    weedPressure: 'None',
    turfHealth: 'Great',
    insectInspection: 'Bugs',
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.errors.length >= 4, true);
});

test('UI preview formatter matches the shared backend module', () => {
  const app = loadApp(html);
  for (const sample of [CLEAN, PROBLEM, {
    customerName: 'Mary-Ann O\'Neil',
    phone: '1-479-555-0144',
    grassType: 'Mixed Warm and Cool',
    weedPressure: 'Moderate',
    turfHealth: 'Bare Spots Noted',
    insectInspection: 'Suspected Grub Activity (Follow Up Recommended)',
    note: 'Side yard wet',
  }, {
    customerName: 'Nguyen, Ana',
    phone: '4795550199',
    grassType: 'Bermuda',
    weedPressure: 'Light',
    turfHealth: 'Bare Spots Noted',
    insectInspection: 'Clear',
  }, {
    customerName: 'Lee, Pat',
    phone: '4795550111',
    grassType: 'Zoysia',
    weedPressure: 'Clean',
    turfHealth: 'Bare Spots Noted',
    insectInspection: 'Clear',
  }]) {
    const backend = sms.formatReportCardSms(sample);
    const ui = app.formatReportCardSms(sample);
    assert.equal(ui.message, backend.message);
    assertSmsSafe(ui.message);
  }
});

test('report card tab markup and chip labels are present', () => {
  assert.match(html, /id="tab-report"/);
  assert.match(html, /Round 1 Report Card/);
  assert.match(html, /Send Report Card Text \(Preview \/ Dry Run\)/);
  for (const label of [
    ...sms.GRASS_TYPES,
    ...sms.WEED_PRESSURE,
    ...sms.TURF_HEALTH,
    ...sms.INSECT_INSPECTION,
  ]) {
    assert.equal(html.includes(label), true, label);
  }
});

function loadApp(source) {
  const match = source.match(/<script>\n([\s\S]*)<\/script>\s*<\/body>/);
  if (!match) throw new Error('inline script not found');
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    Date,
    Math,
    Number,
    String,
    parseInt,
    parseFloat,
    JSON,
    encodeURIComponent,
    Intl,
    localStorage: { store: {}, getItem(k) { return this.store[k] || null; }, setItem(k, v) { this.store[k] = String(v); }, removeItem(k) { delete this.store[k]; } },
    firebase: {
      apps: [],
      initializeApp() {},
      firestore() {
        const chain = {
          collection() { return chain; },
          doc() { return chain; },
          get() { return Promise.resolve({ forEach() {}, exists: false, data() { return {}; } }); },
        };
        return chain;
      },
    },
    navigator: { userAgent: 'node-test', share() { return Promise.resolve(); } },
    matchMedia() { return { matches: false, addEventListener() {}, removeEventListener() {} }; },
    addEventListener() {},
    removeEventListener() {},
    scrollTo() {},
    setInterval() { return 0; },
    clearInterval() {},
    fetch() { return Promise.reject(new Error('no fetch in test')); },
    history: { pushState() {}, replaceState() {}, back() {} },
    location: { reload() {}, search: '' },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  const el = () => ({
    innerHTML: '',
    style: {},
    textContent: '',
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    closest() { return null; },
  });
  sandbox.document = {
    getElementById: el,
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {},
    createElement() { return el(); },
  };
  vm.createContext(sandbox);
  vm.runInContext(match[1], sandbox, { filename: 'index.html' });
  return sandbox;
}
