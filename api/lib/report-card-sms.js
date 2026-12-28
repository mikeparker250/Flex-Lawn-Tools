'use strict';

// Shared Round 1 Lawn Report Card SMS formatter.
// Customer-facing text must stay plain ASCII with zero dashes.
// Preview in the PWA mirrors this module so both sides render the same copy.

const FROM_LINE = '479-404-0800';
const FROM_LINE_SMS = '479.404.0800';
const CHANNEL = 'crm_sms';
const BRAND = 'Flex Lawn Care';
const COMPANY = 'Flex Pest Control';

const GRASS_TYPES = Object.freeze([
  'Bermuda',
  'Zoysia',
  'Tall Fescue',
  'Mixed Warm and Cool',
  'Dormant or Not Sure',
]);

const WEED_PRESSURE = Object.freeze([
  'Clean',
  'Light',
  'Moderate',
  'Heavy',
]);

const TURF_HEALTH = Object.freeze([
  'Thick and Healthy',
  'Normal Seasonal Dormancy',
  'Thin Areas Noted',
  'Bare Spots Noted',
  'Shade or Drainage Stress',
]);

const INSECT_INSPECTION = Object.freeze([
  'Clear',
  'Minor Surface Insect Activity',
  'Suspected Grub Activity (Follow Up Recommended)',
  'Active Turf Pest Found (Office Follow Up)',
]);

const SMS_ASCII_RE = /^[\x0A\x20-\x7E]+$/;
const DASH_RE = /[-\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/;

const WEED_LINES = Object.freeze({
  Clean: 'Weed pressure looked clean.',
  Light: 'Light weed pressure was noted.',
  Moderate: 'Moderate weed pressure was noted.',
  Heavy: 'Heavy weed pressure was noted.',
});

const HEALTH_LINES = Object.freeze({
  'Thick and Healthy': 'The turf looked thick and healthy.',
  'Normal Seasonal Dormancy': 'Normal seasonal dormancy was noted.',
  'Thin Areas Noted': 'Thin areas were noted.',
  'Bare Spots Noted': 'Bare spots were noted.',
  'Shade or Drainage Stress': 'Shade or drainage stress was noted.',
});

const INSECT_LINES = Object.freeze({
  Clear: 'The insect inspection was clear.',
  'Minor Surface Insect Activity': 'Minor surface insect activity was noted.',
  'Suspected Grub Activity (Follow Up Recommended)': 'Suspected grub activity was noted. Follow up recommended.',
  'Active Turf Pest Found (Office Follow Up)': 'Active turf pest found. Office follow up.',
});

function asText(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function toSmsAscii(value) {
  return asText(value)
    .replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D-]/g, ' ')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2022\u2023\u25E6\u2043\u2219]/g, ' ')
    .replace(/[^\x0A\x20-\x7E]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .trim();
}

function oneLine(value) {
  return toSmsAscii(value).replace(/\n+/g, ' ').replace(/[ \t]+/g, ' ').trim();
}

function greetingName(customerName) {
  const clean = oneLine(customerName);
  if (!clean) return 'there';
  const comma = clean.indexOf(',');
  if (comma >= 0) {
    const first = clean.slice(comma + 1).trim();
    if (first) return first.split(/\s+/)[0];
  }
  return clean.split(/\s+/)[0];
}

function digitsOnly(phone) {
  return asText(phone).replace(/\D+/g, '');
}

function normalizePhone(phone) {
  let digits = digitsOnly(phone);
  if (digits.length === 11 && digits.charAt(0) === '1') digits = digits.slice(1);
  if (digits.length !== 10) return null;
  return digits;
}

function formatPhoneSms(phone) {
  const digits = normalizePhone(phone);
  if (!digits) return '';
  return digits.slice(0, 3) + '.' + digits.slice(3, 6) + '.' + digits.slice(6);
}

function turfHintToGrass(turf) {
  if (turf === 'cool') return 'Tall Fescue';
  if (turf === 'mixed') return 'Mixed Warm and Cool';
  if (turf === 'warm') return 'Bermuda';
  return '';
}

function isAllowed(list, value) {
  return list.indexOf(value) !== -1;
}

function validateReportCardInput(input) {
  const errors = [];
  const customerName = oneLine(input && input.customerName);
  const phone = normalizePhone(input && (input.phone || input.toPhone || input.phoneNumber));
  const grassType = oneLine(input && input.grassType);
  const weedPressure = oneLine(input && input.weedPressure);
  const turfHealth = oneLine(input && input.turfHealth);
  const insectInspection = oneLine(input && input.insectInspection);
  const note = oneLine(input && input.note).slice(0, 140);
  const address = oneLine(input && input.address);

  if (!customerName) errors.push('customerName is required');
  if (!phone) errors.push('phone must be a 10 digit US number');
  if (!isAllowed(GRASS_TYPES, grassType)) errors.push('grassType is invalid');
  if (!isAllowed(WEED_PRESSURE, weedPressure)) errors.push('weedPressure is invalid');
  if (!isAllowed(TURF_HEALTH, turfHealth)) errors.push('turfHealth is invalid');
  if (!isAllowed(INSECT_INSPECTION, insectInspection)) errors.push('insectInspection is invalid');

  return {
    ok: errors.length === 0,
    errors,
    value: {
      customerName,
      phone,
      address,
      grassType,
      weedPressure,
      turfHealth,
      insectInspection,
      note,
      appointmentID: input && input.appointmentID != null ? input.appointmentID : null,
      customerID: input && input.customerID != null ? input.customerID : null,
    },
  };
}

function assertSmsSafe(message) {
  const text = asText(message);
  if (!text) throw new Error('SMS message is empty');
  if (DASH_RE.test(text)) throw new Error('SMS message contains a dash');
  if (!SMS_ASCII_RE.test(text)) throw new Error('SMS message contains non ASCII characters');
  return text;
}

function formatReportCardSms(input) {
  const checked = validateReportCardInput(input);
  if (!checked.ok) {
    const err = new Error(checked.errors.join('; '));
    err.errors = checked.errors;
    throw err;
  }
  const row = checked.value;
  const lines = [
    BRAND + ' Round 1 Report Card',
    '',
    'Hi ' + greetingName(row.customerName) + ',',
    '',
    'Your Round 1 lawn visit is complete. Here is the report card from today.',
    '',
    'Grass type: ' + row.grassType,
    'Weed pressure: ' + row.weedPressure,
    'Turf health: ' + row.turfHealth,
    'Insect inspection: ' + row.insectInspection,
    '',
    WEED_LINES[row.weedPressure],
    HEALTH_LINES[row.turfHealth],
    INSECT_LINES[row.insectInspection],
  ];
  if (row.note) {
    lines.push('');
    lines.push('Note: ' + row.note);
  }
  lines.push('');
  lines.push('Thank you for choosing ' + BRAND + '.');
  lines.push('Questions? Call or text ' + FROM_LINE_SMS + '.');
  lines.push('');
  lines.push(COMPANY);

  const message = assertSmsSafe(lines.join('\n'));
  return {
    message,
    charCount: message.length,
    channel: CHANNEL,
    fromLine: FROM_LINE,
    fromLineSms: FROM_LINE_SMS,
    toPhone: row.phone,
    customerName: row.customerName,
  };
}

function previewReportCardSms(input) {
  try {
    return { ok: true, ...formatReportCardSms(input) };
  } catch (err) {
    return { ok: false, errors: err.errors || [err.message || 'Unable to format SMS'] };
  }
}

module.exports = {
  FROM_LINE,
  FROM_LINE_SMS,
  CHANNEL,
  BRAND,
  COMPANY,
  GRASS_TYPES,
  WEED_PRESSURE,
  TURF_HEALTH,
  INSECT_INSPECTION,
  SMS_ASCII_RE,
  toSmsAscii,
  oneLine,
  greetingName,
  digitsOnly,
  normalizePhone,
  formatPhoneSms,
  turfHintToGrass,
  validateReportCardInput,
  assertSmsSafe,
  formatReportCardSms,
  previewReportCardSms,
};
