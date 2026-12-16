/**
 * @typedef {{ name: string, expected: unknown, actual: unknown, ok: boolean }} ReportCheck
 * @typedef {{ meta: object, rows: unknown[], totals: object, checks: ReportCheck[] }} ReportResult
 */

function createReportCheck(name, expected, actual) {
  return { name, expected, actual, ok: Object.is(expected, actual) };
}

function createReportResult({ meta = {}, rows = [], totals = {}, checks = [] } = {}) {
  if (!Array.isArray(rows) || !Array.isArray(checks)) {
    throw new TypeError("report rows and checks must be arrays");
  }
  return { meta, rows, totals, checks };
}

module.exports = { createReportCheck, createReportResult };
