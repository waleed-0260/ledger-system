// Stock and reports share one configuration row. A data reset may leave
// the schema intact but remove that row. Let the database supply defaults.
async function readSettings(db) {
  const select = "SELECT allow_negative_stock, cycle_start_weekday::int AS cycle_start_weekday FROM stock_settings WHERE id = TRUE";
  const [settings] = await db.$queryRawUnsafe(select);
  if (settings) return settings;

  // A concurrent settings change must win over the default.
  await db.$executeRawUnsafe("INSERT INTO stock_settings (id) VALUES (TRUE) ON CONFLICT (id) DO NOTHING");
  const [restored] = await db.$queryRawUnsafe(select);
  if (!restored) throw new Error("Could not initialize stock and report settings");
  return restored;
}

module.exports = { readSettings };
