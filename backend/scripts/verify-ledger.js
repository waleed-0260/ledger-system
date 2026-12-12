const { PrismaClient } = require("@prisma/client");
const { expectDbError } = require("../test/db-error");
require("dotenv").config();

function normalizeUrl(url) {
  if (!url) return url;
  return url.trim().replace(/^['"]|['"]$/g, "");
}

// Neon auto-suspends idle computes and the first connection has to wake it.
// Give Prisma a longer connect window than the 5s default.
function withConnectTimeout(url) {
  if (!url) return url;
  const additions = [];
  if (!/[?&]connect_timeout=/.test(url)) additions.push("connect_timeout=30");
  if (!/[?&]pool_timeout=/.test(url)) additions.push("pool_timeout=30");
  if (additions.length === 0) return url;
  return `${url}${url.includes("?") ? "&" : "?"}${additions.join("&")}`;
}

function getTestDatabaseUrl() {
  const testUrl = normalizeUrl(process.env.TEST_DATABASE_URL);
  const configuredDbUrl = normalizeUrl(process.env.DATABASE_URL);
  if (!testUrl) {
    throw new Error("TEST_DATABASE_URL is required. Refusing to run against a non-test database.");
  }
  if (configuredDbUrl && testUrl === configuredDbUrl) {
    throw new Error("TEST_DATABASE_URL must not equal DATABASE_URL.");
  }
  const lower = testUrl.toLowerCase();
  if (/(^|[^a-z])(prod|production|main|primary)([^a-z]|$)/.test(lower)) {
    throw new Error("TEST_DATABASE_URL looks unsafe (contains prod/production/main/primary). Refusing to run.");
  }
  process.env.TEST_DATABASE_URL = testUrl;
  return testUrl;
}

async function main() {
  const url = getTestDatabaseUrl();
  // Force app DB to guarded URL before loading app modules (plus a longer
  // connect timeout so a suspended Neon compute can wake up).
  const dbUrl = withConnectTimeout(url);
  process.env.DATABASE_URL = dbUrl;
  const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });

  const q = (sql, ...params) => prisma.$queryRawUnsafe(sql, ...params);
  const exec = (sql, ...params) => prisma.$executeRawUnsafe(sql, ...params);

  console.log("== Safety guard ==");
  console.log("TEST_DATABASE_URL present:", Boolean(process.env.TEST_DATABASE_URL));
  console.log("DATABASE_URL forced to TEST_DATABASE_URL for this process:", process.env.DATABASE_URL === dbUrl);

  console.log("\n== Apply migrations ==");
  const { spawnSync } = require("node:child_process");
  const mig = spawnSync(process.execPath, ["db/migrate.js"], { cwd: __dirname + "/..", stdio: "inherit", env: { ...process.env, DATABASE_URL: dbUrl } });
  if (mig.status !== 0) throw new Error("migration failed");

  console.log("\n== 2a pre-check ==");
  const pre = await q(`
    SELECT id::text, status, gross_amount::text, total_deductions::text, net_amount::text
    FROM bills
    WHERE (status IN ('confirmed','void') AND net_amount < 0)
       OR (status IN ('confirmed','void') AND net_amount <> gross_amount - total_deductions)
  `);
  console.log(JSON.stringify(pre, null, 2));
  if (pre.length) throw new Error("Pre-check returned rows. Stop.");

  console.log("\n== 2b status string finding (code) ==");
  console.log("Draft cancel -> status='cancelled' (bills.repo.cancel). Confirmed void -> status='void' (bills.repo.setVoided).");

  console.log("\n== Reset transactional tables ==");
  await exec(`TRUNCATE TABLE bill_dues, journal_lines, journal_entries, bill_deductions, bill_items, bills, audit_log, traders RESTART IDENTITY CASCADE`);

  console.log("\n== Seed ==");
  const traders = [];
  for (const [name, phone] of [["Trader One","0300000001"],["Trader Two","0300000002"],["Trader Three","0300000003"]]) {
    const rows = await q(`INSERT INTO traders (name, phone) VALUES ($1,$2) RETURNING id::text AS id, name`, name, phone);
    traders.push(rows[0]);
  }
  const accounts = await q(`SELECT id::text AS id, code, name FROM accounts ORDER BY code`);
  const types = await q(`SELECT id::text AS id, name, direction FROM deduction_types ORDER BY id`);
  console.log("traders:", traders);
  console.log("accounts:", accounts.map(a=>a.code));

  // Load app services after DATABASE_URL is forced.
  const path = require("node:path");
  for (const k of Object.keys(require.cache)) {
    if (k.includes(`${path.sep}backend${path.sep}src${path.sep}`)) delete require.cache[k];
  }
  const { recalculateBill } = require("../src/services/recalculate");
  const app = require("../index"); // exports app
  const http = require("node:http");
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  const api = async (method, p, body) => {
    const doFetch = async () => {
      const res = await fetch(base + p, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
      const text = await res.text();
      let json = null; try { json = JSON.parse(text); } catch {}
      return { status: res.status, json, text };
    };
    // Retry idempotent GETs when the server hits a transient Neon connection
    // error (rendered as a generic 500). Never retry writes: a retried POST
    // could double-insert.
    if (method === "GET") {
      let out = await doFetch();
      for (let attempt = 0; attempt < 2 && out.status === 500 && /internal server error/i.test(out.text); attempt++) {
        await new Promise((r) => setTimeout(r, 1500));
        out = await doFetch();
      }
      return out;
    }
    return doFetch();
  };

  const results = [];
  const rec = (id, name, expected, actual, pass) => { results.push({ id, name, expected, actual, pass }); console.log(`\n[${pass ? "PASS" : "FAIL"}] ${id} ${name}\n  expected: ${expected}\n  actual: ${actual}`); };
  // Runs a statement expected to be blocked and returns either "blocked: <real
  // message>" (pass) or "FAILED: <why it did not demonstrably block>".
  const blockedCheck = async (label, promise, pattern) => {
    try {
      const message = await expectDbError(promise, pattern, label);
      return `blocked: ${message}`;
    } catch (e) {
      return `FAILED: ${e.message}`;
    }
  };
  const traderId = traders[0].id;
  const typeId = (name, direction) => types.find(t=>t.name===name && t.direction===direction).id;

  // S1
  const b1 = await api("POST", "/api/bills", { trader_id: traderId, direction: "payable_to_trader", bill_date: "2026-01-01" });
  const b1id = b1.json.id;
  await api("POST", `/api/bills/${b1id}/items`, { item_name: "Wheat", quantity: "1.000", unit: "kg", rate: "100000.00" });
  await api("POST", `/api/bills/${b1id}/deductions`, { deduction_type_id: typeId("Commission","payable_to_trader"), calc_method: "fixed", value: "2000.00" });
  await api("POST", `/api/bills/${b1id}/deductions`, { deduction_type_id: typeId("Labor","payable_to_trader"), calc_method: "fixed", value: "500.00" });
  const c1 = await api("POST", `/api/bills/${b1id}/confirm`, {});
  const d1 = await q(`SELECT original_amount::text AS original, paid_amount::text AS paid, outstanding_amount::text AS outstanding, status FROM bill_dues WHERE bill_id=$1::bigint`, b1id);
  const je1 = await q(`SELECT COUNT(*)::int AS c FROM journal_entries WHERE source_type='bill' AND source_id=$1::bigint`, b1id);
  const bal1 = await q(`SELECT running_balance::text AS bal FROM v_trader_ledger WHERE trader_id=$1::bigint ORDER BY entry_date DESC, entry_id DESC, line_id DESC LIMIT 1`, traderId);
  rec("S1","confirm payable", "net 97500, 1 JE, due 97500/0/open, balance 97500", `status=${c1.status} net=${c1.json?.bill?.net_amount} je=${je1[0].c} due=${JSON.stringify(d1[0])} bal=${bal1[0]?.bal}`, c1.status===200 && c1.json.bill.net_amount==="97500.00" && je1[0].c===1 && d1[0]?.original==="97500.00" && d1[0]?.paid==="0.00" && bal1[0]?.bal==="97500.00");

  // S2
  const b2 = await api("POST", "/api/bills", { trader_id: traderId, direction: "payable_to_trader", bill_date: "2026-01-02" });
  const b2id = b2.json.id;
  await api("POST", `/api/bills/${b2id}/items`, { item_name: "Rice", quantity: "1.000", unit: "kg", rate: "50000.00" });
  const c2 = await api("POST", `/api/bills/${b2id}/confirm`, {});
  // The latest balance must be read newest-first. Ordering ASC with LIMIT 1
  // returns the OLDEST line, which is why S2 previously read 97,500 (S1's line).
  const bal2 = await q(`SELECT running_balance::text AS bal FROM v_trader_ledger WHERE trader_id=$1::bigint ORDER BY entry_date DESC, entry_id DESC, line_id DESC LIMIT 1`, traderId);
  const dueCount = await q(`SELECT COUNT(*)::int AS c FROM bill_dues WHERE trader_id=$1::bigint`, traderId);

  console.log("\n== S2 diagnostics ==");
  console.log("S1 bill id/trader:", b1id, b1.json?.trader_id, "S2 bill id/trader:", b2id, b2.json?.trader_id);
  console.log("balance read trader_id used:", traderId);
  const s2bills = await q(`SELECT id::text AS id, trader_id::text AS trader_id, status, net_amount::text AS net_amount FROM bills WHERE id IN ($1::bigint,$2::bigint) ORDER BY id`, b1id, b2id);
  console.log("both bills:", JSON.stringify(s2bills, null, 2));
  const s2lines = await q(`SELECT je.source_id::text AS bill_id, a.code AS account_code, jl.trader_id::text AS trader_id, jl.debit::text AS debit, jl.credit::text AS credit FROM journal_lines jl JOIN journal_entries je ON je.id=jl.entry_id JOIN accounts a ON a.id=jl.account_id WHERE je.source_type='bill' AND je.source_id IN ($1::bigint,$2::bigint) ORDER BY je.source_id, jl.id`, b1id, b2id);
  console.log("journal_lines for both bills:", JSON.stringify(s2lines, null, 2));
  const s2sum = await q(`SELECT jl.trader_id::text AS trader_id, COALESCE(SUM(jl.credit - jl.debit),0)::text AS sum_credit_minus_debit FROM journal_lines jl WHERE jl.trader_id=$1::bigint GROUP BY jl.trader_id`, traderId);
  console.log("per-trader sum(credit - debit):", JSON.stringify(s2sum));
  const s2ledger = await api("GET", `/api/traders/${traderId}/ledger?page=1&limit=200`);
  console.log("raw ledger API opening:", s2ledger.json?.opening_balance, "closing:", s2ledger.json?.closing_balance);
  console.log("raw ledger API rows:", JSON.stringify(s2ledger.json?.rows, null, 2));

  rec("S2","second bill", "balance 147500, 2 dues", `status=${c2.status} bill1=${b1id}/trader ${b1.json?.trader_id} bill2=${b2id}/trader ${b2.json?.trader_id} readTrader=${traderId} bal=${bal2[0]?.bal} dueCount=${dueCount[0].c}`, c2.status===200 && bal2[0]?.bal==="147500.00" && dueCount[0].c===2);

  // S3
  const t2 = traders[1].id;
  const b3 = await api("POST", "/api/bills", { trader_id: t2, direction: "receivable_from_trader", bill_date: "2026-01-03" });
  const b3id = b3.json.id;
  await api("POST", `/api/bills/${b3id}/items`, { item_name: "Corn", quantity: "1.000", unit: "kg", rate: "10000.00" });
  await api("POST", `/api/bills/${b3id}/deductions`, { deduction_type_id: typeId("Discount","receivable_from_trader"), calc_method:"fixed", value:"1000.00" });
  const c3 = await api("POST", `/api/bills/${b3id}/confirm`, {});
  const bal3 = await q(`SELECT running_balance::text AS bal FROM v_trader_ledger WHERE trader_id=$1::bigint ORDER BY entry_date DESC, entry_id DESC, line_id DESC LIMIT 1`, t2);
  rec("S3","receivable opposite sign", "net 9000, balance -9000", `status=${c3.status} net=${c3.json?.bill?.net_amount} bal=${bal3[0]?.bal}`, c3.status===200 && c3.json.bill.net_amount==="9000.00" && bal3[0]?.bal==="-9000.00");

  // S4
  const c1b = await api("POST", `/api/bills/${b1id}/confirm`, {});
  const je1b = await q(`SELECT COUNT(*)::int AS c FROM journal_entries WHERE source_type='bill' AND source_id=$1::bigint`, b1id);
  rec("S4","confirm twice", "second rejected, one JE", `status=${c1b.status} body=${c1b.text} jeCount=${je1b[0].c}`, c1b.status>=400 && je1b[0].c===1);

  // S5
  const b5 = await api("POST", "/api/bills", { trader_id: traderId, direction: "payable_to_trader", bill_date: "2026-01-04" });
  const b5id = b5.json.id;
  await api("POST", `/api/bills/${b5id}/items`, { item_name: "X", quantity: "1.000", unit: "kg", rate: "100.00" });
  const [rA, rB] = await Promise.all([api("POST", `/api/bills/${b5id}/confirm`, {}), api("POST", `/api/bills/${b5id}/confirm`, {})]);
  const je5 = await q(`SELECT COUNT(*)::int AS c FROM journal_entries WHERE source_type='bill' AND source_id=$1::bigint`, b5id);
  const okCount = [rA,rB].filter(r=>r.status===200).length;
  rec("S5","concurrent confirm", "one success, one failure, one JE", `statuses=${rA.status},${rB.status} ok=${okCount} je=${je5[0].c}`, okCount===1 && je5[0].c===1);

  // S6 forced failure after journal insert (test hook). Confirms no partial commit.
  const b6 = await api("POST", "/api/bills", { trader_id: traderId, direction: "payable_to_trader", bill_date: "2026-01-05" });
  const b6id = b6.json.id;
  await api("POST", `/api/bills/${b6id}/items`, { item_name: "Y", quantity: "1.000", unit: "kg", rate: "200.00" });
  const { setTestHookAfterJournalInsert } = require("../src/accounting/engine");
  setTestHookAfterJournalInsert(async () => {
    const err = new Error("TEST_HOOK_FAIL_AFTER_JOURNAL_INSERT");
    err.expectedTestFailure = true;
    throw err;
  });
  let c6;
  try { c6 = await api("POST", `/api/bills/${b6id}/confirm`, {}); } finally { setTestHookAfterJournalInsert(null); }
  const b6row = await q(`SELECT status FROM bills WHERE id=$1::bigint`, b6id);
  const je6 = await q(`SELECT COUNT(*)::int AS c FROM journal_entries WHERE source_type='bill' AND source_id=$1::bigint`, b6id);
  const due6 = await q(`SELECT COUNT(*)::int AS c FROM bill_dues WHERE bill_id=$1::bigint`, b6id);
  const audit6 = await q(`SELECT COUNT(*)::int AS c FROM audit_log WHERE entity_type='bill' AND entity_id=$1::bigint AND action='confirm'`, b6id);
  rec("S6","failure rolls back", "confirm fails, bill draft, no JE/dues/confirm-audit", `status=${c6.status} billStatus=${b6row[0].status} je=${je6[0].c} due=${due6[0].c} audit=${audit6[0].c}`, c6.status>=400 && b6row[0].status==='draft' && je6[0].c===0 && due6[0].c===0 && audit6[0].c===0);

  // S7
  const b7 = await api("POST", "/api/bills", { trader_id: traderId, direction: "payable_to_trader", bill_date: "2026-01-06" });
  const b7id = b7.json.id;
  await api("POST", `/api/bills/${b7id}/items`, { item_name: "Z", quantity: "1.000", unit: "kg", rate: "100.00" });
  await api("POST", `/api/bills/${b7id}/deductions`, { deduction_type_id: typeId("Labor","payable_to_trader"), calc_method:"fixed", value:"100.00" });
  const c7 = await api("POST", `/api/bills/${b7id}/confirm`, {});
  const due7 = await q(`SELECT COUNT(*)::int AS c FROM bill_dues WHERE bill_id=$1::bigint`, b7id);
  rec("S7","net zero", "confirm ok, net 0, no due row", `status=${c7.status} net=${c7.json?.bill?.net_amount} dueCount=${due7[0].c}`, c7.status===200 && c7.json.bill.net_amount==="0.00" && due7[0].c===0);

  // S8
  const b8 = await api("POST", "/api/bills", { trader_id: traderId, direction: "payable_to_trader", bill_date: "2026-01-07" });
  const b8id = b8.json.id;
  await api("POST", `/api/bills/${b8id}/items`, { item_name: "Z", quantity: "1.000", unit: "kg", rate: "100.00" });
  await api("POST", `/api/bills/${b8id}/deductions`, { deduction_type_id: typeId("Labor","payable_to_trader"), calc_method:"fixed", value:"150.00" });
  const c8 = await api("POST", `/api/bills/${b8id}/confirm`, {});
  rec("S8","deductions > gross", "confirm blocked 400", `status=${c8.status} body=${c8.text}`, c8.status===400);

  // S9
  const b9 = await api("POST", "/api/bills", { trader_id: traderId, direction: "payable_to_trader", bill_date: "2026-01-08" });
  const b9id = b9.json.id;
  await api("POST", `/api/bills/${b9id}/items`, { item_name: "R", quantity: "3.000", unit: "kg", rate: "33.34" });
  await exec(`UPDATE bill_items SET rate=33.335 WHERE bill_id=$1::bigint`, b9id);
  await recalculateBill(prisma, b9id);
  await api("POST", `/api/bills/${b9id}/deductions`, { deduction_type_id: typeId("Commission","payable_to_trader"), calc_method:"percent", value:"2.5" });
  const c9 = await api("POST", `/api/bills/${b9id}/confirm`, {});
  const j9 = await q(`SELECT debit::text, credit::text FROM journal_lines jl JOIN journal_entries je ON je.id=jl.entry_id WHERE je.source_id=$1::bigint AND je.source_type='bill' ORDER BY jl.id`, b9id);
  rec("S9","rounding", "confirm ok and balanced", `status=${c9.status} net=${c9.json?.bill?.net_amount} lines=${JSON.stringify(j9)}`, c9.status===200);

  // S10/X2. A dedicated bill on a fresh trader so the three balances are
  // unambiguous: before the bill (0), after confirm, after void (back to 0).
  // Also proves void is blocked while the due is paid, then works after restore.
  console.log("\n== S10/X2: void (happy path + blocked while paid) ==");
  const x2Trader = traders[2].id;
  const x2Before = await q(`SELECT running_balance::text AS bal FROM v_trader_ledger WHERE trader_id=$1::bigint ORDER BY entry_date DESC, entry_id DESC, line_id DESC LIMIT 1`, x2Trader);
  const beforeBill = x2Before[0]?.bal ?? "0.00";
  const x2 = await api("POST", "/api/bills", { trader_id: x2Trader, direction: "payable_to_trader", bill_date: "2026-02-01" });
  const x2id = x2.json.id;
  await api("POST", `/api/bills/${x2id}/items`, { item_name: "Voidable", quantity: "1.000", unit: "kg", rate: "5000.00" });
  const x2c = await api("POST", `/api/bills/${x2id}/confirm`, {});
  const afterConfirm = (await q(`SELECT running_balance::text AS bal FROM v_trader_ledger WHERE trader_id=$1::bigint ORDER BY entry_date DESC, entry_id DESC, line_id DESC LIMIT 1`, x2Trader))[0]?.bal;

  // Record a real payment (committed), then prove void is blocked until it is
  // reversed. No direct bill_dues writes: the reconciliation trigger forbids them.
  const s10key = require("node:crypto").randomUUID();
  const s10pay = await api("POST", `/api/bills/${x2id}/payments`, { amount: "1000.00", payment_date: "2026-02-02", idempotency_key: s10key });
  const dueBefore = await q(`SELECT paid_amount::text AS paid, outstanding_amount::text AS outstanding, status FROM bill_dues WHERE bill_id=$1::bigint`, x2id);
  const vPaid = await api("POST", `/api/bills/${x2id}/void`, { reason: "should be blocked while paid" });
  const billAfterPaid = await q(`SELECT status FROM bills WHERE id=$1::bigint`, x2id);
  const revAfterPaid = await q(`SELECT COUNT(*)::int AS c FROM journal_entries WHERE source_type='bill' AND source_id=$1::bigint AND kind='reversal'`, x2id);
  const dueAfterPaid = await q(`SELECT paid_amount::text AS paid, outstanding_amount::text AS outstanding, status FROM bill_dues WHERE bill_id=$1::bigint`, x2id);

  // Reverse the payment, then void for real.
  await api("POST", `/api/payments/${s10pay.json.payment.id}/reverse`, { reason: "restore for void" });
  const v2 = await api("POST", `/api/bills/${x2id}/void`, { reason: "test void after restoring payment" });
  const afterVoid = (await q(`SELECT running_balance::text AS bal FROM v_trader_ledger WHERE trader_id=$1::bigint ORDER BY entry_date DESC, entry_id DESC, line_id DESC LIMIT 1`, x2Trader))[0]?.bal ?? "0.00";
  const dueVoid = await q(`SELECT status FROM bill_dues WHERE bill_id=$1::bigint`, x2id);
  const revX2 = await q(`SELECT COUNT(*)::int AS c FROM journal_entries WHERE source_type='bill' AND source_id=$1::bigint AND kind='reversal'`, x2id);
  const dueUnchanged = dueBefore[0]?.paid === dueAfterPaid[0]?.paid && dueBefore[0]?.outstanding === dueAfterPaid[0]?.outstanding && dueBefore[0]?.status === dueAfterPaid[0]?.status;
  rec("S10/X2","void confirmed bill", "blocked while paid; after restore and void, balance returns to pre-bill", `blockedStatus=${vPaid.status} blockedMsg=${vPaid.text} billAfterPaid=${billAfterPaid[0]?.status} reversalAfterPaid=${revAfterPaid[0].c} dueUnchanged=${dueUnchanged} restoreStatus=${v2.status} bill=${v2.json?.bill?.status} due=${dueVoid[0]?.status} reversal=${revX2[0].c} beforeBill=${beforeBill} afterConfirm=${afterConfirm} afterVoid=${afterVoid}`, vPaid.status===409 && /Reverse payments first/.test(vPaid.text) && billAfterPaid[0]?.status==='confirmed' && revAfterPaid[0].c===0 && dueUnchanged && v2.status===200 && v2.json?.bill?.status==='void' && dueVoid[0]?.status==='void' && revX2[0].c===1 && afterVoid===beforeBill);

  console.log("\n== Payments (P-series via HTTP API) ==");
  const uuid = () => require("node:crypto").randomUUID();
  const pb = await api("POST", "/api/bills", { trader_id: traderId, direction: "payable_to_trader", bill_date: "2026-04-01" });
  const pbId = pb.json.id;
  await api("POST", `/api/bills/${pbId}/items`, { item_name: "Payment target", quantity: "1.000", unit: "kg", rate: "1000.00" });
  await api("POST", `/api/bills/${pbId}/confirm`, {});
  const payKey = uuid();
  const pay1 = await api("POST", `/api/bills/${pbId}/payments`, { amount: "400.00", payment_date: "2026-04-02", idempotency_key: payKey });
  const payReplay = await api("POST", `/api/bills/${pbId}/payments`, { amount: "400.00", payment_date: "2026-04-02", idempotency_key: payKey });
  const payOver = await api("POST", `/api/bills/${pbId}/payments`, { amount: "700.00", payment_date: "2026-04-02", idempotency_key: uuid() });
  const pbDetail = await api("GET", `/api/bills/${pbId}`);
  const payLines = pay1.json?.journal_entry?.lines ?? [];
  const cashLine = payLines.find((l) => l.account_code === "1000");
  const payableLine = payLines.find((l) => l.account_code === "2000");
  rec(
    "P1/P6/P3",
    "part payment, idempotent replay, overpay rejected",
    "201 partial due 600 then replay 200 same payment, overpay 409",
    `pay=${pay1.status} replay=${payReplay.status} replayFlag=${payReplay.json?.idempotent_replay} sameId=${payReplay.json?.payment?.id === pay1.json?.payment?.id} over=${payOver.status} duePaid=${pbDetail.json?.due?.paid_amount} dueOut=${pbDetail.json?.due?.outstanding_amount} dueStatus=${pbDetail.json?.due?.status} payableDr=${payableLine?.debit} cashCr=${cashLine?.credit}`,
    pay1.status === 201 &&
      payReplay.status === 200 &&
      payReplay.json?.idempotent_replay === true &&
      payReplay.json?.payment?.id === pay1.json?.payment?.id &&
      payOver.status === 409 &&
      pbDetail.json?.due?.paid_amount === "400.00" &&
      pbDetail.json?.due?.outstanding_amount === "600.00" &&
      pbDetail.json?.due?.status === "partial" &&
      payableLine?.debit === "400.00" &&
      cashLine?.credit === "400.00"
  );

  const payRev = await api("POST", `/api/payments/${pay1.json.payment.id}/reverse`, { reason: "verify reversal" });
  const pbAfterRev = await api("GET", `/api/bills/${pbId}`);
  const payRev2 = await api("POST", `/api/payments/${pay1.json.payment.id}/reverse`, { reason: "twice" });
  rec(
    "P8/P9",
    "reverse payment reopens due; double reverse blocked",
    "reverse 200 -> open 1000, second reverse 409",
    `rev=${payRev.status} due=${pbAfterRev.json?.due?.status} paid=${pbAfterRev.json?.due?.paid_amount} out=${pbAfterRev.json?.due?.outstanding_amount} rev2=${payRev2.status}`,
    payRev.status === 200 &&
      payRev.json?.payment?.status === "reversed" &&
      pbAfterRev.json?.due?.status === "open" &&
      pbAfterRev.json?.due?.paid_amount === "0.00" &&
      pbAfterRev.json?.due?.outstanding_amount === "1000.00" &&
      payRev2.status === 409
  );

  const cashSql = (await q(`SELECT round(COALESCE(SUM(jl.debit - jl.credit), 0), 2)::text AS bal FROM journal_lines jl JOIN accounts a ON a.id = jl.account_id WHERE a.code = '1000'`))[0].bal;
  const cbDaily = await api("GET", "/api/cash-book?view=daily");
  const cbLines = await api("GET", "/api/cash-book?view=lines&page=1&limit=100");
  rec(
    "P14",
    "cash book matches cash ledger",
    "daily and lines closing == cash account sum(debit-credit)",
    `sql=${cashSql} daily=${cbDaily.json?.closing_balance} lines=${cbLines.json?.closing_balance} dailyIn=${cbDaily.json?.totals?.cash_in} dailyOut=${cbDaily.json?.totals?.cash_out}`,
    cbDaily.status === 200 &&
      cbLines.status === 200 &&
      cbDaily.json?.closing_balance === cashSql &&
      cbLines.json?.closing_balance === cashSql
  );

  // X1. Opening/closing are checked against independent SUMs over journal_lines
  // (not the view's own opening/closing functions), the first visible row's
  // running balance is recomputed, and the date range is inclusive at both ends.
  const x1From = "2026-01-02";
  const x1To = "2026-01-08";
  const ledgerAll = await api("GET", `/api/traders/${traderId}/ledger?page=1&limit=200`);
  const ledgerFiltered = await api("GET", `/api/traders/${traderId}/ledger?from=${x1From}&to=${x1To}&page=1&limit=200`);
  const x1OpeningSql = (await q(`SELECT round(COALESCE(SUM(jl.credit - jl.debit),0),2)::text AS bal FROM journal_lines jl JOIN journal_entries je ON je.id=jl.entry_id WHERE jl.trader_id=$1::bigint AND je.entry_date < $2::date`, traderId, x1From))[0].bal;
  const x1InRangeSql = (await q(`SELECT round(COALESCE(SUM(jl.credit - jl.debit),0),2)::text AS bal FROM journal_lines jl JOIN journal_entries je ON je.id=jl.entry_id WHERE jl.trader_id=$1::bigint AND je.entry_date >= $2::date AND je.entry_date <= $3::date`, traderId, x1From, x1To))[0].bal;
  const x1ClosingSql = (await q(`SELECT round(COALESCE(SUM(jl.credit - jl.debit),0),2)::text AS bal FROM journal_lines jl JOIN journal_entries je ON je.id=jl.entry_id WHERE jl.trader_id=$1::bigint AND je.entry_date <= $2::date`, traderId, x1To))[0].bal;
  const x1Rows = ledgerFiltered.json?.rows ?? [];
  const x1First = x1Rows[0];
  const x1FirstExpected = x1First ? (Number(x1OpeningSql) + Number(x1First.credit) - Number(x1First.debit)).toFixed(2) : null;
  const x1SumExpected = (Number(x1OpeningSql) + Number(x1InRangeSql)).toFixed(2);
  const x1HasFrom = x1Rows.some(r => r.entry_date === x1From);
  const x1HasTo = x1Rows.some(r => r.entry_date === x1To);
  const x1Pass = ledgerAll.status===200 && ledgerFiltered.status===200 &&
    ledgerFiltered.json.opening_balance === x1OpeningSql &&
    ledgerFiltered.json.closing_balance === x1ClosingSql &&
    x1First && x1First.running_balance === x1FirstExpected &&
    x1SumExpected === x1ClosingSql && x1HasFrom && x1HasTo;
  rec("X1","date filter opening/closing (independent)", "opening=SQL sum before from; first row = opening+movement; opening+range=closing; range inclusive", `opening=${ledgerFiltered.json?.opening_balance} sqlOpening=${x1OpeningSql} firstRowRun=${x1First?.running_balance} firstExpected=${x1FirstExpected} inRange=${x1InRangeSql} closing=${ledgerFiltered.json?.closing_balance} sqlClosing=${x1ClosingSql} closingAll=${ledgerAll.json?.closing_balance} hasFrom=${x1HasFrom} hasTo=${x1HasTo}`, x1Pass);

  // X3/X4/X5
  const bx = await api("POST", "/api/bills", { trader_id: traderId, direction: "payable_to_trader", bill_date: "2026-01-09" });
  const bxid = bx.json.id;
  await api("POST", `/api/bills/${bxid}/items`, { item_name: "N", quantity: "1.000", unit: "kg", rate: "100.00" });
  await api("POST", `/api/bills/${bxid}/deductions`, { deduction_type_id: typeId("Labor","payable_to_trader"), calc_method:"fixed", value:"150.00" });
  const bxGet = await api("GET", `/api/bills/${bxid}`);
  const cx = await api("POST", `/api/bills/${bxid}/confirm`, {});
  const nonnegCons = await q(`SELECT conname FROM pg_constraint WHERE conrelid='bills'::regclass AND contype='c' AND conname LIKE '%nonneg%'`);
  const nonnegName = nonnegCons[0]?.conname ?? "chk_bills_net_nonneg_when_posted";
  const nonnegPattern = new RegExp(nonnegName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const x5 = await blockedCheck("X5 posted negative net", prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`UPDATE bills SET status='confirmed', confirmed_at=now(), net_amount=-1, gross_amount=0, total_deductions=1 WHERE id=$1::bigint`, bxid);
    throw new Error("rollback");
  }), nonnegPattern);
  const cancelx = await api("POST", `/api/bills/${bxid}/cancel`, {});
  rec("X3","negative-net draft visible, confirm blocked", "draft net -50, confirm 400", `draftNet=${bxGet.json?.net_amount} confirmStatus=${cx.status} body=${cx.text}`, bxGet.json?.net_amount==="-50.00" && cx.status===400);
  rec("X4","cancel negative-net draft", "cancel ok", `status=${cancelx.status} billStatus=${cancelx.json?.status}`, cancelx.status===200 && cancelx.json.status==='cancelled');
  rec("X5","DB constraint blocks posted negative net", `DB rejects with ${nonnegName}`, x5, x5.startsWith('blocked:') && x5.includes(nonnegName));

  // X6
  const x6 = {};
  x6.current_user = (await q(`SELECT current_user`))[0];
  x6.owner = await q(`SELECT tableowner, tablename FROM pg_tables WHERE schemaname='public' AND tablename IN ('journal_lines','journal_entries','audit_log') ORDER BY tablename`);
  x6.is_superuser = (await q(`SELECT rolsuper FROM pg_roles WHERE rolname=current_user`))[0];
  try {
    await prisma.$transaction(async (tx) => { await tx.$executeRawUnsafe(`TRUNCATE journal_lines`); throw new Error("rollback"); });
  } catch (e) { x6.truncate_journal_lines = e.message === 'rollback' ? 'ALLOWED (rolled back)' : `BLOCKED: ${e.message.split('\n')[0]}`; }
  rec("X6","role/truncate facts", "report only", JSON.stringify(x6), true);

  // S11/S12
  const editAttempt = await api("POST", `/api/bills/${b1id}/items`, { item_name: "late", quantity: "1.000", unit:"kg", rate:"1.00" });
  const s11sql = await blockedCheck("S11 bill_items update", prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`UPDATE bill_items SET rate=999 WHERE bill_id=$1::bigint`, b1id);
    throw new Error('rollback');
  }), /not a draft|read-only/i);
  rec("S11","edit confirmed blocked", "API blocked and SQL blocked (not a draft/read-only)", `api=${editAttempt.status} sql=${s11sql}`, editAttempt.status>=400 && s11sql.startsWith('blocked:'));
  const s12a = await blockedCheck("S12 journal_lines update", prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`UPDATE journal_lines SET debit=0 WHERE entry_id IN (SELECT id FROM journal_entries WHERE source_id=$1::bigint)`, b1id);
    throw new Error('rollback');
  }), /immutable/i);
  const s12b = await blockedCheck("S12 audit_log delete", prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`DELETE FROM audit_log WHERE entity_type='bill' AND entity_id=$1::bigint`, b1id);
    throw new Error('rollback');
  }), /append-only/i);
  rec("S12","immutable journal/audit", "both blocked (journal immutable / audit append-only)", `journal=${s12a} audit=${s12b}`, s12a.startsWith('blocked:') && s12b.startsWith('blocked:'));

  console.log('\n== Reconciliation queries (after scenarios incl. void) ==');
  const rq = [
    ['R1', `SELECT entry_id, SUM(debit) AS d, SUM(credit) AS c FROM journal_lines GROUP BY entry_id HAVING SUM(debit) <> SUM(credit)`],
    ['R2', `SELECT SUM(debit) = SUM(credit) AS balanced FROM journal_lines`],
    ['R3', `SELECT b.id FROM bills b WHERE b.status = 'confirmed' AND NOT EXISTS (SELECT 1 FROM journal_entries je WHERE je.source_type = 'bill' AND je.source_id = b.id)`],
    ['R4', `SELECT b.id FROM bills b WHERE b.status = 'confirmed' AND b.net_amount > 0 AND NOT EXISTS (SELECT 1 FROM bill_dues d WHERE d.bill_id = b.id)`],
    ['R5', `SELECT source_id, COUNT(*) FROM journal_entries WHERE source_type = 'bill' AND kind = 'post' GROUP BY source_id HAVING COUNT(*) > 1`],
    ['R6', `SELECT b.id FROM bills b WHERE b.net_amount <> b.gross_amount - b.total_deductions OR b.gross_amount <> COALESCE((SELECT SUM(amount) FROM bill_items WHERE bill_id = b.id), 0) OR b.total_deductions <> COALESCE((SELECT SUM(amount) FROM bill_deductions WHERE bill_id = b.id), 0)`],
    ['R7', `SELECT d.bill_id FROM bill_dues d JOIN bills b ON b.id = d.bill_id WHERE d.original_amount <> b.net_amount`],
    ['R8', `WITH ledger AS (SELECT trader_id, SUM(credit - debit) AS bal FROM journal_lines WHERE trader_id IS NOT NULL GROUP BY trader_id), dues AS (SELECT trader_id, SUM(CASE WHEN direction = 'payable_to_trader' THEN outstanding_amount ELSE -outstanding_amount END) AS bal FROM bill_dues WHERE status <> 'void' GROUP BY trader_id) SELECT COALESCE(l.trader_id, d.trader_id) AS trader_id, l.bal AS ledger_bal, d.bal AS dues_bal FROM ledger l FULL JOIN dues d ON d.trader_id = l.trader_id WHERE COALESCE(l.bal,0) <> COALESCE(d.bal,0)`],
    ['R9', `SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND data_type IN ('real', 'double precision', 'money')`],
    ['R10', `SELECT b.id FROM bills b WHERE b.status = 'void' AND NOT EXISTS (SELECT 1 FROM journal_entries je WHERE je.source_type = 'bill' AND je.source_id = b.id AND je.kind = 'reversal')`],
    ['PR1', `SELECT p.id FROM payments p WHERE p.status = 'reversed' AND NOT EXISTS (SELECT 1 FROM journal_entries je WHERE je.source_type = 'payment' AND je.source_id = p.id AND je.kind = 'reversal')`],
    ['PR2', `WITH paid AS (SELECT bill_id, SUM(amount) AS paid FROM payments WHERE status = 'posted' GROUP BY bill_id) SELECT COALESCE(p.bill_id, d.bill_id) AS bill_id, COALESCE(p.paid, 0) AS payments_paid, COALESCE(d.paid_amount, 0) AS dues_paid FROM paid p FULL JOIN bill_dues d ON d.bill_id = p.bill_id WHERE COALESCE(p.paid, 0) <> COALESCE(d.paid_amount, 0)`],
    ['PR3', `SELECT p.id FROM payments p JOIN bills b ON b.id = p.bill_id WHERE p.status = 'posted' AND (b.status <> 'confirmed' OR p.direction <> b.direction)`],
    ['PR4', `SELECT d.bill_id FROM bill_dues d WHERE d.paid_amount > d.original_amount OR d.paid_amount < 0`],
  ];
  const invariantProblems = [];
  for (const [name, sql] of rq) {
    const rows = await q(sql);
    console.log(`\n== ${name} ==\n${JSON.stringify(rows, null, 2)}`);
    if (name === "R9") continue; // report-only type scan
    if (name === "R2") {
      if (!(rows[0] && rows[0].balanced === true)) invariantProblems.push("R2 not balanced");
    } else if (rows.length) {
      invariantProblems.push(`${name} returned ${rows.length} row(s)`);
    }
  }
  rec(
    "R/PR",
    "reconciliation invariants",
    "all checks empty; R2 balanced=true",
    invariantProblems.length ? invariantProblems.join("; ") : "clean",
    invariantProblems.length === 0
  );

  // S13
  console.log('\n== S13 synthetic load ==');
  const synthTrader = traders[2].id;
  const synthAccount = accounts.find(a=>a.code==='2000').id;
  // 50,000 entries -> 50,000 trader lines (plus 50,000 null-trader lines).
  // Insert entries+lines in one transaction so the deferred balance trigger sees balanced entries at commit.
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`INSERT INTO journal_entries (entry_date, source_type, source_id, kind, description) SELECT ('2025-01-01'::date + (g % 365)), 'bill', g, 'post', 'synthetic' FROM generate_series(100000, 149999) g`);
    await tx.$executeRawUnsafe(`INSERT INTO journal_lines (entry_id, account_id, trader_id, debit, credit, line_note) SELECT je.id, $1::bigint, $2::bigint, 0, 10.00, 'synthetic' FROM journal_entries je WHERE je.description='synthetic'`, synthAccount, synthTrader);
    await tx.$executeRawUnsafe(`INSERT INTO journal_lines (entry_id, account_id, trader_id, debit, credit, line_note) SELECT je.id, (SELECT id FROM accounts WHERE code='5000'), NULL, 10.00, 0, 'synthetic' FROM journal_entries je WHERE je.description='synthetic'`);
  }, { timeout: 300000 });
  const countLines = await q(`SELECT COUNT(*)::int AS c FROM journal_lines WHERE trader_id=$1::bigint`, synthTrader);
  console.log('synthetic lines for trader:', countLines[0]);
  // Refresh statistics so the planner has real row estimates instead of rows=1.
  console.log('\n== ANALYZE (refresh planner statistics) ==');
  await exec(`ANALYZE journal_lines`);
  await exec(`ANALYZE journal_entries`);
  await exec(`ANALYZE accounts`);
  console.log('ANALYZE journal_lines; ANALYZE journal_entries; ANALYZE accounts; done');
  for (const [label, sql, params] of [
    ['trader ledger (no date filter)', `EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM v_trader_ledger WHERE trader_id=$1::bigint ORDER BY entry_date, entry_id, line_id LIMIT 50 OFFSET 0`, [synthTrader]],
    ['trader ledger (date filter)', `EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM v_trader_ledger WHERE trader_id=$1::bigint AND entry_date >= '2025-06-01' AND entry_date <= '2025-06-30' ORDER BY entry_date, entry_id, line_id LIMIT 50 OFFSET 0`, [synthTrader]],
    ['general ledger (account)', `EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM v_general_ledger WHERE account_id=$1::bigint ORDER BY entry_date, entry_id, line_id LIMIT 50 OFFSET 0`, [synthAccount]],
  ]) {
    const rows = await q(sql, ...params);
    console.log(`\n== EXPLAIN ${label} ==`);
    console.log(rows.map(r=>r['QUERY PLAN']).join('\n'));
  }

  console.log('\n== Cleanup synthetic data ==');
  await exec(`TRUNCATE TABLE payments, bill_dues, journal_lines, journal_entries, bill_deductions, bill_items, bills, audit_log, traders RESTART IDENTITY CASCADE`);
  console.log('transactional tables reset');

  console.log('\n== Scenario summary ==');
  const passed = results.filter(r=>r.pass).length;
  const failed = results.filter(r=>!r.pass).length;
  console.log(JSON.stringify({ passed, failed, total: results.length }, null, 2));

  server.close();
  await prisma.$disconnect();
  if (failed) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
