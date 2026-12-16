const { badRequest } = require("../../lib/errors");

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function parseDate(value) {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) {
    throw badRequest("date must be a date in YYYY-MM-DD format");
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw badRequest("date is not a valid date");
  }
  return parsed;
}

function formatDate(date) {
  return date.toISOString().slice(0, 10);
}

function getSixDayCycle(date, startWeekday = 1) {
  if (!Number.isInteger(startWeekday) || startWeekday < 0 || startWeekday > 6) {
    throw badRequest("startWeekday must be an integer from 0 to 6");
  }

  const current = parseDate(date);
  const weekday = current.getUTCDay();
  const offset = (weekday - startWeekday + 7) % 7;
  const cycleStart = new Date(current.getTime() - offset * DAY_MS);
  const cycleEnd = new Date(cycleStart.getTime() + 5 * DAY_MS);

  return { from: formatDate(cycleStart), to: formatDate(cycleEnd) };
}

module.exports = { getSixDayCycle };
