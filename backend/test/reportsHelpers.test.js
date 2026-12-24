const test = require("node:test");
const assert = require("node:assert/strict");
const {
  parseDateRange,
  getSixDayCycle,
  roundMoney,
  moneyToFixed,
  createReportCheck,
  createReportResult,
} = require("../src/services/reports");
const { reportSettingsSchema } = require("../src/schemas/reports");

test("date range defaults to the current Karachi business date", () => {
  assert.equal(
    parseDateRange({}, { now: new Date("2025-01-01T18:59:59.999Z") }).from,
    "2025-01-01"
  );
  assert.deepEqual(
    parseDateRange({}, { now: new Date("2025-01-01T19:00:00.000Z") }),
    {
      from: "2025-01-02",
      to: "2025-01-02",
      timezone: "Asia/Karachi",
    }
  );
});

test("date ranges are inclusive and allow exactly 31 days by default", () => {
  assert.deepEqual(parseDateRange({ from: "2025-01-01", to: "2025-01-31" }), {
    from: "2025-01-01",
    to: "2025-01-31",
    timezone: "Asia/Karachi",
  });
  assert.throws(
    () => parseDateRange({ from: "2025-01-01", to: "2025-02-01" }),
    /cannot exceed 31 days/
  );
  assert.throws(
    () =>
      parseDateRange(
        { from: "2025-01-01", to: "2025-02-01" },
        { allowLongRange: "true" }
      ),
    /cannot exceed 31 days/
  );
  assert.deepEqual(
    parseDateRange(
      { from: "2025-01-01", to: "2025-02-01" },
      { allowLongRange: true }
    ).to,
    "2025-02-01"
  );
});

test("date ranges reject invalid, reversed, and malformed dates", () => {
  assert.throws(
    () => parseDateRange({ from: "2025-02-02", to: "2025-02-01" }),
    /from cannot be after to/
  );
  assert.throws(
    () => parseDateRange({ from: "2025-02-30", to: "2025-02-30" }),
    /not a valid date/
  );
  assert.throws(
    () => parseDateRange({ from: "2025/02/01", to: "2025-02-01" }),
    /YYYY-MM-DD/
  );
});

test("six-day cycles include Monday through Saturday and map Sunday to the prior cycle", () => {
  assert.deepEqual(getSixDayCycle("2025-01-06"), {
    from: "2025-01-06",
    to: "2025-01-11",
  });
  assert.deepEqual(getSixDayCycle("2025-01-11"), {
    from: "2025-01-06",
    to: "2025-01-11",
  });
  assert.deepEqual(getSixDayCycle("2025-01-12"), {
    from: "2025-01-06",
    to: "2025-01-11",
  });
});

test("six-day cycles honor a configured start weekday and validate it", () => {
  assert.deepEqual(getSixDayCycle("2025-01-08", 0), {
    from: "2025-01-05",
    to: "2025-01-10",
  });
  assert.throws(() => getSixDayCycle("2025-01-08", 7), /integer from 0 to 6/);
});

test("money rounds half-up to numeric and fixed two-decimal values", () => {
  assert.equal(roundMoney("1.005"), 1.01);
  assert.equal(roundMoney("-1.005"), -1.01);
  assert.equal(moneyToFixed("123.4"), "123.40");
});

test("report results expose checks without hiding mismatches", () => {
  const mismatch = createReportCheck("sales total", 10, 9.99);
  assert.deepEqual(mismatch, {
    name: "sales total",
    expected: 10,
    actual: 9.99,
    ok: false,
  });
  assert.deepEqual(
    createReportResult({ rows: [], totals: { amount: 10 }, checks: [mismatch] }),
    { meta: {}, rows: [], totals: { amount: 10 }, checks: [mismatch] }
  );
});

test("cycle start setting accepts only weekdays from zero through six", () => {
  assert.equal(reportSettingsSchema.safeParse({ cycle_start_weekday: 0 }).success, true);
  assert.equal(reportSettingsSchema.safeParse({ cycle_start_weekday: 6 }).success, true);
  assert.equal(reportSettingsSchema.safeParse({ cycle_start_weekday: 7 }).success, false);
  assert.equal(reportSettingsSchema.safeParse({ cycle_start_weekday: 1.5 }).success, false);
});

test("missing report settings are restored once using database defaults", async () => {
  const reports = require("../src/repositories/reports.repo");
  const stock = require("../src/repositories/stock.repo");
  let rows = [];
  let inserts = 0;
  const db = {
    async $queryRawUnsafe() { return rows; },
    async $executeRawUnsafe(sql) {
      assert.match(sql, /ON CONFLICT \(id\) DO NOTHING/);
      inserts++;
      rows = [{ cycle_start_weekday: 1, allow_negative_stock: false }];
    },
  };
  assert.deepEqual(await reports.getSettings(db), { cycle_start_weekday: 1 });
  assert.equal(await stock.getStockSetting(db), false);
  rows = [{ cycle_start_weekday: 0, allow_negative_stock: true }];
  assert.deepEqual(await reports.getSettings(db), { cycle_start_weekday: 0 });
  assert.equal(await stock.getStockSetting(db), true);
  assert.equal(inserts, 1);
});
