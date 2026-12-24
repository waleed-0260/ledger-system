require("dotenv").config();
const fs = require("node:fs");
const path = require("node:path");
const { Client } = require("pg");

async function repair() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL required");
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  const sql = fs.readFileSync(path.join(__dirname, "../db/migrations/028_restore_billing_defaults.sql"), "utf8");
  await client.connect();
  try {
    // A single PostgreSQL simple query runs all three statements atomically.
    const results = await client.query(sql);
    console.log("Accounts, deduction types and expense categories restored:", results.map(r => r.rowCount));
  } finally {
    await client.end();
  }
}

repair().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
