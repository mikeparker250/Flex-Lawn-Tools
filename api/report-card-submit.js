'use strict';

const {
  CHANNEL,
  FROM_LINE,
  formatReportCardSms,
  validateReportCardInput,
} = require('./lib/report-card-sms');

function nonempty(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function liveSendEnabled() {
  return process.env.REPORT_CARD_LIVE_SEND === 'true';
}

function readBody(req) {
  if (!req) return {};
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string' && req.body.trim()) {
    try { return JSON.parse(req.body); } catch (err) { return null; }
  }
  return {};
}

function safeError(err, secrets) {
  let message = err && err.message ? String(err.message) : 'Report card submit failed';
  for (const secret of secrets || []) {
    if (secret && message.includes(secret)) return 'Report card submit failed';
  }
  return message.slice(0, 300);
}

async function postLiveSms(payload, fetchImpl) {
  const url = process.env.REPORT_CARD_CRM_SMS_URL;
  const token = process.env.REPORT_CARD_CRM_SMS_TOKEN;
  if (!nonempty(url)) {
    const err = new Error('CRM SMS webhook is not configured');
    err.statusCode = 503;
    throw err;
  }
  const doFetch = fetchImpl || fetch;
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (nonempty(token)) headers.Authorization = 'Bearer ' + token.trim();
  const res = await doFetch(url.trim(), {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res || !res.ok) {
    const status = res && res.status ? res.status : 0;
    const err = new Error('CRM SMS send failed (' + status + ')');
    err.statusCode = 502;
    throw err;
  }
  return true;
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!req || req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const body = readBody(req);
  if (body == null) {
    res.status(400).json({ error: 'JSON body is required' });
    return;
  }

  const checked = validateReportCardInput(body);
  if (!checked.ok) {
    res.status(400).json({ error: 'Invalid report card', details: checked.errors });
    return;
  }

  let formatted;
  try {
    formatted = formatReportCardSms(checked.value);
  } catch (err) {
    res.status(400).json({ error: safeError(err) });
    return;
  }

  const dryRun = !liveSendEnabled();
  const result = {
    ok: true,
    dryRun,
    channel: CHANNEL,
    fromLine: FROM_LINE,
    toPhone: formatted.toPhone,
    message: formatted.message,
    charCount: formatted.charCount,
  };

  if (dryRun) {
    res.status(200).json(result);
    return;
  }

  try {
    await postLiveSms({
      channel: CHANNEL,
      fromLine: FROM_LINE,
      toPhone: formatted.toPhone,
      message: formatted.message,
      customerName: formatted.customerName,
      appointmentID: checked.value.appointmentID,
      customerID: checked.value.customerID,
    });
    result.dryRun = false;
    result.sent = true;
    res.status(200).json(result);
  } catch (err) {
    const status = err && err.statusCode ? err.statusCode : 502;
    res.status(status).json({
      error: safeError(err, [process.env.REPORT_CARD_CRM_SMS_TOKEN, process.env.REPORT_CARD_CRM_SMS_URL]),
    });
  }
}

module.exports = handler;
module.exports.liveSendEnabled = liveSendEnabled;
