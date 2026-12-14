const Decimal = require("decimal.js");

function calculateLaaga({ enabled, totalQuantity, rate }) {
  if (!enabled) return "0.00";
  return new Decimal(String(totalQuantity))
    .mul(String(rate))
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    .toFixed(2);
}

module.exports = { calculateLaaga };
