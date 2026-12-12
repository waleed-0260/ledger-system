const Decimal = require("decimal.js");
const { INAYAT_CONFIG } = require("../config/inayatConfig");

const MONEY_DP = INAYAT_CONFIG.MONEY_DP;
const RATE_DP = INAYAT_CONFIG.RATE_DP;

function money(value) {
  return new Decimal(String(value ?? 0)).toDecimalPlaces(
    MONEY_DP,
    Decimal.ROUND_HALF_UP
  );
}

function rate(value) {
  return new Decimal(String(value ?? 0)).toDecimalPlaces(
    RATE_DP,
    Decimal.ROUND_HALF_UP
  );
}

function positiveNumber(value, label) {
  let dec;
  try {
    dec = new Decimal(String(value));
  } catch {
    throw new Error(`${label} is not a number`);
  }
  if (!dec.isFinite() || dec.isNaN()) throw new Error(`${label} is not a number`);
  return dec;
}

function validateMethod(method) {
  if (method == null || method === "") return INAYAT_CONFIG.DEFAULT_METHOD;
  if (!INAYAT_CONFIG.ENTRY_METHODS.includes(method)) {
    throw new Error(`unknown Inayat method: ${method}`);
  }
  return method;
}

/**
 * Pure per-line calculation. Amount is authoritative; rate is derived, so a
 * fixed total never drifts because of rate rounding.
 *
 * Inputs may be strings/numbers. Returns money/rate strings.
 */
function computeItem({
  quantity,
  actualRate,
  enabled = false,
  method = null,
  value = 0,
}) {
  const qty = positiveNumber(quantity, "quantity");
  if (!qty.gt(0)) throw new Error("quantity must be greater than zero");

  const rate2 = positiveNumber(actualRate, "actual rate");
  if (rate2.isNegative()) throw new Error("actual rate must be non-negative");

  const actualAmount = money(qty.times(rate2));

  if (!enabled) {
    return {
      method: null,
      value: "0.0000",
      actualRate: rate(rate2).toFixed(RATE_DP),
      actualAmount: actualAmount.toFixed(MONEY_DP),
      inayatRate: "0.0000",
      inayatAmount: "0.00",
      rateWithInayat: rate(rate2).toFixed(RATE_DP),
      displayedAmount: actualAmount.toFixed(MONEY_DP),
    };
  }

  const nextMethod = validateMethod(method);
  const nextValue = positiveNumber(value ?? 0, "Inayat value");
  if (nextValue.isNegative()) throw new Error("Inayat value must be non-negative");
  if (nextMethod === "percent" && nextValue.gt(100)) {
    throw new Error("Inayat percent must be between 0 and 100");
  }

  let inayatAmount;
  let inayatRate;

  if (nextMethod === "per_unit") {
    inayatRate = rate(nextValue);
    inayatAmount = money(qty.times(nextValue));
  } else if (nextMethod === "percent") {
    inayatAmount = money(actualAmount.times(nextValue).div(100));
    inayatRate = rate(inayatAmount.div(qty));
  } else {
    inayatAmount = money(nextValue);
    inayatRate = rate(inayatAmount.div(qty));
  }

  const displayedAmount = actualAmount.plus(inayatAmount);
  const rateWithInayat = rate(rate2.plus(inayatRate));

  return {
    method: nextMethod,
    value: rate(nextValue).toFixed(RATE_DP),
    actualRate: rate(rate2).toFixed(RATE_DP),
    actualAmount: actualAmount.toFixed(MONEY_DP),
    inayatRate: inayatRate.toFixed(RATE_DP),
    inayatAmount: inayatAmount.toFixed(MONEY_DP),
    rateWithInayat: rateWithInayat.toFixed(RATE_DP),
    displayedAmount: displayedAmount.toFixed(MONEY_DP),
  };
}

function computeBillTotals(computedItems) {
  let actual = new Decimal(0);
  let inayat = new Decimal(0);
  let displayed = new Decimal(0);

  for (const item of computedItems) {
    actual = actual.plus(item.actualAmount);
    inayat = inayat.plus(item.inayatAmount);
    displayed = displayed.plus(item.displayedAmount);
  }

  return {
    actual_sales_total: actual.toFixed(MONEY_DP),
    inayat_sale_total: inayat.toFixed(MONEY_DP),
    displayed_sales_total: displayed.toFixed(MONEY_DP),
  };
}

function commissionBase(actualTotal, displayedTotal, basis = INAYAT_CONFIG.COMMISSION_BASIS) {
  return basis === "actual" ? actualTotal : displayedTotal;
}

module.exports = {
  computeItem,
  computeBillTotals,
  commissionBase,
  validateMethod,
  money,
  rate,
  MONEY_DP,
  RATE_DP,
};
