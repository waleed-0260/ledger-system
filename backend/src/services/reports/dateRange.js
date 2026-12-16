const { badRequest } = require("../../lib/errors");
const { BUSINESS_TIMEZONE, businessToday } = require("../../lib/businessDate");

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 31;

function parseDate(value, label) {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) {
    throw badRequest(`${label} must be a date in YYYY-MM-DD format`);
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw badRequest(`${label} is not a valid date`);
  }
  return parsed;
}

function parseDateRange({ from, to } = {}, { allowLongRange = false, now } = {}) {
  const today = businessToday(now);
  const resolvedFrom = from ?? to ?? today;
  const resolvedTo = to ?? from ?? today;
  const fromDate = parseDate(resolvedFrom, "from");
  const toDate = parseDate(resolvedTo, "to");

  if (fromDate > toDate) {
    throw badRequest("from cannot be after to");
  }

  const inclusiveDays = Math.floor((toDate - fromDate) / DAY_MS) + 1;
  if (allowLongRange !== true && inclusiveDays > MAX_RANGE_DAYS) {
    throw badRequest(`date range cannot exceed ${MAX_RANGE_DAYS} days`);
  }

  return { from: resolvedFrom, to: resolvedTo, timezone: BUSINESS_TIMEZONE };
}

module.exports = { parseDateRange, MAX_RANGE_DAYS };
