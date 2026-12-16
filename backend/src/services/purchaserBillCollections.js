const Decimal = require("decimal.js");

function calculateBillCollections(entries) {
  const bills = new Map();
  const oldestFirst = [];
  const advances = [];

  function applyCredit(amount, isPayment, billList = oldestFirst) {
    let remaining = new Decimal(amount);
    for (const bill of billList) {
      if (!remaining.gt(0)) break;
      if (!bill.outstanding.gt(0)) continue;

      const applied = remaining.lt(bill.outstanding)
        ? remaining
        : bill.outstanding;
      bill.outstanding = bill.outstanding.minus(applied);
      if (isPayment) bill.paid = bill.paid.plus(applied);
      remaining = remaining.minus(applied);
    }
    return remaining;
  }

  function applyAdvances(bill) {
    while (bill.outstanding.gt(0) && advances.length > 0) {
      const advance = advances[0];
      const remaining = applyCredit(
        advance.amount,
        advance.isPayment,
        [bill]
      );
      if (remaining.isZero()) {
        advances.shift();
      } else {
        advance.amount = remaining;
        break;
      }
    }
  }

  for (const entry of entries) {
    const billId = entry.bill_id == null ? null : String(entry.bill_id);
    const debit = new Decimal(String(entry.debit ?? "0"));
    const credit = new Decimal(String(entry.credit ?? "0"));

    if (entry.entry_type === "sale" && billId && debit.gt(0)) {
      const bill = {
        billed: debit,
        paid: new Decimal(0),
        outstanding: debit,
      };
      bills.set(billId, bill);
      oldestFirst.push(bill);
      applyAdvances(bill);
      continue;
    }

    if (entry.source_type === "receipt" && credit.gt(0)) {
      const remaining = applyCredit(credit, true);
      if (remaining.gt(0)) advances.push({ amount: remaining, isPayment: true });
      continue;
    }

    if (entry.entry_type === "return_refund" && credit.gt(0)) {
      const bill = billId ? bills.get(billId) : null;
      const remaining = applyCredit(credit, false, bill ? [bill] : []);
      if (remaining.gt(0)) advances.push({ amount: remaining, isPayment: false });
    }
  }

  return new Map(
    [...bills].map(([billId, bill]) => [
      billId,
      {
        billed_amount: bill.billed.toFixed(2),
        paid_amount: bill.paid.toFixed(2),
        outstanding_amount: bill.outstanding.toFixed(2),
      },
    ])
  );
}

module.exports = { calculateBillCollections };
