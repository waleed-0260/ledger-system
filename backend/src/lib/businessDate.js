// Business dates must not depend on the server's timezone. All "today"
// decisions (payment dates, reversal entry dates, overdue labels) use the
// business timezone so a late-night write near midnight stays on the same
// calendar day the users see.
const BUSINESS_TIMEZONE = "Asia/Karachi";

function businessToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const get = (type) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

module.exports = { BUSINESS_TIMEZONE, businessToday };
