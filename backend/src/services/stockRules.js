const Decimal = require("decimal.js");

function allocateFromBatches(quantity, batches) {
  let remaining = new Decimal(String(quantity));
  const allocations = [];

  for (const batch of batches) {
    if (remaining.isZero()) break;
    const available = new Decimal(String(batch.qty_remaining));
    const allocated = Decimal.min(remaining, available);
    if (allocated.gt(0)) {
      allocations.push({ batch, quantity: allocated.toFixed(3) });
      remaining = remaining.minus(allocated);
    }
  }

  return { allocations, remainder: remaining.toFixed(3) };
}

function stockMovement({ entry_type, stock_in, stock_out, returned }) {
  const incoming = new Decimal(String(stock_in ?? 0));
  const outgoing = new Decimal(String(stock_out ?? 0));
  const returnedQuantity = new Decimal(String(returned ?? 0));

  if (entry_type === "return_to_supplier") {
    return incoming.minus(outgoing).minus(returnedQuantity);
  }
  if (entry_type === "buyer_return") {
    return incoming.minus(outgoing).plus(returnedQuantity);
  }
  return incoming.minus(outgoing);
}

function hasPositiveQuantity(value) {
  return new Decimal(String(value)).gt(0);
}

module.exports = { allocateFromBatches, stockMovement, hasPositiveQuantity };
