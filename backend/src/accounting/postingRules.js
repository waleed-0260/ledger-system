const Decimal = require("decimal.js");
const { ACCOUNT_CODES, DIRECTIONS } = require("./accountCodes");

// Rounds a numeric-ish value to a 2dp money string using decimal arithmetic.
// Decimal.js defaults to ROUND_HALF_UP, which matches SQL numeric round().
function toMoney(value) {
  if (value == null) return "0.00";
  return new Decimal(String(value)).toFixed(2);
}

function addLine(lines, account, { debit, credit, traderId = null, note = null }) {
  const d = new Decimal(String(debit ?? 0));
  const c = new Decimal(String(credit ?? 0));

  if (d.isZero() && c.isZero()) return;
  if (!d.isZero() && !c.isZero()) {
    throw new Error("a journal line cannot carry both a debit and a credit");
  }
  if (d.isNegative() || c.isNegative()) {
    throw new Error("journal line amounts must be non-negative");
  }

  lines.push({
    account_id: String(account.id),
    account_code: account.code,
    trader_id: traderId == null ? null : String(traderId),
    debit: d.isZero() ? "0.00" : d.toFixed(2),
    credit: c.isZero() ? "0.00" : c.toFixed(2),
    note: note ?? null,
  });
}

function resolveDeductionAccount(deduction, accountsByCode) {
  const code = deduction.account_code ?? deduction.accountCode;
  if (code && accountsByCode?.[code]) return accountsByCode[code];

  if (deduction.account?.id != null) return deduction.account;

  if (deduction.account_id != null) {
    const found = Object.values(accountsByCode ?? {}).find(
      (acct) => String(acct.id) === String(deduction.account_id)
    );
    if (found) return found;
  }

  throw new Error("deduction account is not configured");
}

// Pure posting rules for a confirmed bill. Returns balanced journal lines.
// See the two posting tables in the accounting model:
//   payable:    Dr Goods Purchased (gross), Cr each deduction, Cr Trader Payable (net)
//   receivable: Dr Trader Receivable (net), Dr each deduction, Cr Goods Sold (gross)
function buildBillPostingLines(bill, deductions, accountsByCode) {
  if (!bill) throw new Error("bill is required");

  const direction = bill.direction;
  if (direction !== DIRECTIONS.PAYABLE && direction !== DIRECTIONS.RECEIVABLE) {
    throw new Error(`unknown bill direction: ${direction}`);
  }

  function account(code) {
    const acct = accountsByCode?.[code];
    if (!acct) throw new Error(`account ${code} is not configured`);
    return acct;
  }

  const lines = [];
  const gross = toMoney(bill.gross_amount);
  const net = toMoney(bill.net_amount);
  if (new Decimal(net).isNegative()) {
    throw new Error("Deductions exceed gross amount");
  }
  const traderId = bill.trader_id ?? null;

  if (direction === DIRECTIONS.PAYABLE) {
    addLine(lines, account(ACCOUNT_CODES.GOODS_PURCHASED), {
      debit: gross,
      note: "Goods purchased",
    });

    for (const deduction of deductions ?? []) {
      addLine(lines, resolveDeductionAccount(deduction, accountsByCode), {
        credit: toMoney(deduction.amount),
        note: deduction.type_name ?? deduction.name ?? null,
      });
    }

    addLine(lines, account(ACCOUNT_CODES.TRADER_PAYABLE), {
      credit: net,
      traderId,
      note: "Trader payable",
    });
  } else {
    addLine(lines, account(ACCOUNT_CODES.TRADER_RECEIVABLE), {
      debit: net,
      traderId,
      note: "Trader receivable",
    });

    for (const deduction of deductions ?? []) {
      addLine(lines, resolveDeductionAccount(deduction, accountsByCode), {
        debit: toMoney(deduction.amount),
        note: deduction.type_name ?? deduction.name ?? null,
      });
    }

    addLine(lines, account(ACCOUNT_CODES.GOODS_SOLD), {
      credit: gross,
      note: "Goods sold",
    });
  }

  if (lines.length < 2) {
    throw new Error("a journal entry needs at least two lines");
  }

  const debitTotal = lines.reduce(
    (total, line) => total.plus(line.debit),
    new Decimal(0)
  );
  const creditTotal = lines.reduce(
    (total, line) => total.plus(line.credit),
    new Decimal(0)
  );
  if (!debitTotal.equals(creditTotal)) {
    throw new Error(
      `posting is unbalanced: debit ${debitTotal.toFixed(2)} <> credit ${creditTotal.toFixed(2)}`
    );
  }

  return lines;
}

// Pure posting rules for a cash payment against a confirmed bill's due.
//   payable (we pay the trader):    Dr Trader Payable,  Cr Cash
//   receivable (trader pays us):    Dr Cash,            Cr Trader Receivable
// The trader id rides on the payable/receivable line so the trader ledger
// carries the settlement, not the cash line.
function buildPaymentPostingLines(payment, accountsByCode) {
  if (!payment) throw new Error("payment is required");

  const direction = payment.direction;
  if (direction !== DIRECTIONS.PAYABLE && direction !== DIRECTIONS.RECEIVABLE) {
    throw new Error(`unknown payment direction: ${direction}`);
  }

  function account(code) {
    const acct = accountsByCode?.[code];
    if (!acct) throw new Error(`account ${code} is not configured`);
    return acct;
  }

  const amount = toMoney(payment.amount);
  if (!new Decimal(amount).gt(0)) {
    throw new Error("payment amount must be greater than zero");
  }
  const traderId = payment.trader_id ?? null;
  if (traderId == null) throw new Error("payment must carry a trader");

  const lines = [];
  if (direction === DIRECTIONS.PAYABLE) {
    addLine(lines, account(ACCOUNT_CODES.TRADER_PAYABLE), {
      debit: amount,
      traderId,
      note: "Trader payable settled",
    });
    addLine(lines, account(ACCOUNT_CODES.CASH), {
      credit: amount,
      note: "Cash paid",
    });
  } else {
    addLine(lines, account(ACCOUNT_CODES.CASH), {
      debit: amount,
      note: "Cash received",
    });
    addLine(lines, account(ACCOUNT_CODES.TRADER_RECEIVABLE), {
      credit: amount,
      traderId,
      note: "Trader receivable settled",
    });
  }

  if (lines.length < 2) {
    throw new Error("a journal entry needs at least two lines");
  }

  const debitTotal = lines.reduce(
    (total, line) => total.plus(line.debit),
    new Decimal(0)
  );
  const creditTotal = lines.reduce(
    (total, line) => total.plus(line.credit),
    new Decimal(0)
  );
  if (!debitTotal.equals(creditTotal)) {
    throw new Error(
      `posting is unbalanced: debit ${debitTotal.toFixed(2)} <> credit ${creditTotal.toFixed(2)}`
    );
  }

  return lines;
}

module.exports = { buildBillPostingLines, buildPaymentPostingLines, toMoney };
