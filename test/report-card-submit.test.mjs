import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const handler = require('../api/report-card-submit.js');
const sms = require('../api/lib/report-card-sms.js');

const VALID = {
  customerName: 'Brook, K',
  phone: '4795550101',
  grassType: 'Bermuda',
  weedPressure: 'Clean',
  turfHealth: 'Thick and Healthy',
  insectInspection: 'Clear',
};

test('submit defaults to dry run and does not call a live webhook', async () => {
  const prev = saveEnv();
  delete process.env.REPORT_CARD_LIVE_SEND;
  process.env.REPORT_CARD_CRM_SMS_URL = 'https://example.test/sms';
  const original = global.fetch;
  let called = false;
  global.fetch = async () => { called = true; throw new Error('should not send'); };
  try {
    const res = mockRes();
    await handler({ method: 'POST', body: VALID }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.dryRun, true);
    assert.equal(res.body.channel, 'crm_sms');
    assert.equal(res.body.fromLine, '479-404-0800');
    assert.equal(res.body.toPhone, '4795550101');
    assert.equal(res.body.message, sms.formatReportCardSms(VALID).message);
    assert.equal(res.body.charCount, res.body.message.length);
    assert.equal(called, false);
    assert.equal(res.headers['cache-control'], 'no-store');
  } finally {
    global.fetch = original;
    restoreEnv(prev);
  }
});

test('REPORT_CARD_LIVE_SEND must be the string true before any live attempt', async () => {
  const prev = saveEnv();
  process.env.REPORT_CARD_LIVE_SEND = 'TRUE';
  const original = global.fetch;
  let called = false;
  global.fetch = async () => { called = true; throw new Error('should not send'); };
  try {
    const res = mockRes();
    await handler({ method: 'POST', body: VALID }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.dryRun, true);
    assert.equal(called, false);
  } finally {
    global.fetch = original;
    restoreEnv(prev);
  }
});

test('invalid input is rejected and GET is not allowed', async () => {
  const bad = mockRes();
  await handler({ method: 'POST', body: { customerName: 'Pat' } }, bad);
  assert.equal(bad.statusCode, 400);
  assert.equal(bad.body.error, 'Invalid report card');

  const get = mockRes();
  await handler({ method: 'GET', body: VALID }, get);
  assert.equal(get.statusCode, 405);
});

test('live mode posts to the CRM webhook only when explicitly enabled', async () => {
  const prev = saveEnv();
  process.env.REPORT_CARD_LIVE_SEND = 'true';
  process.env.REPORT_CARD_CRM_SMS_URL = 'https://example.test/crm-sms';
  process.env.REPORT_CARD_CRM_SMS_TOKEN = 'secret-token';
  const original = global.fetch;
  const calls = [];
  global.fetch = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, status: 200 };
  };
  try {
    const res = mockRes();
    await handler({ method: 'POST', body: VALID }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.dryRun, false);
    assert.equal(res.body.sent, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://example.test/crm-sms');
    const payload = JSON.parse(calls[0].init.body);
    assert.equal(payload.fromLine, '479-404-0800');
    assert.equal(payload.channel, 'crm_sms');
    assert.equal(payload.message.includes('-'), false);
  } finally {
    global.fetch = original;
    restoreEnv(prev);
  }
});

function mockRes() {
  return {
    statusCode: 0,
    body: null,
    headers: {},
    setHeader(name, value) { this.headers[String(name).toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

function saveEnv() {
  return {
    REPORT_CARD_LIVE_SEND: process.env.REPORT_CARD_LIVE_SEND,
    REPORT_CARD_CRM_SMS_URL: process.env.REPORT_CARD_CRM_SMS_URL,
    REPORT_CARD_CRM_SMS_TOKEN: process.env.REPORT_CARD_CRM_SMS_TOKEN,
  };
}

function restoreEnv(prev) {
  for (const [key, value] of Object.entries(prev)) {
    if (value == null) delete process.env[key];
    else process.env[key] = value;
  }
}
