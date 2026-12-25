export type ReportRange = { from: string; to: string };

const DAY_MS = 24 * 60 * 60 * 1000;

export function businessToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function parseDate(date: string): Date {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  ) {
    throw new Error("date must be a valid YYYY-MM-DD value");
  }
  return parsed;
}

export function addDays(date: string, days: number): string {
  return new Date(parseDate(date).getTime() + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

export function getSixDayCycle(
  date: string,
  startWeekday = 1
): ReportRange {
  if (!Number.isInteger(startWeekday) || startWeekday < 0 || startWeekday > 6) {
    throw new Error("startWeekday must be an integer from 0 to 6");
  }
  const current = parseDate(date);
  const offset = (current.getUTCDay() - startWeekday + 7) % 7;
  const from = addDays(date, -offset);
  return { from, to: addDays(from, 5) };
}

export function getPreviousSixDayCycle(
  date: string,
  startWeekday = 1
): ReportRange {
  const current = getSixDayCycle(date, startWeekday);
  return getSixDayCycle(addDays(current.from, -1), startWeekday);
}
