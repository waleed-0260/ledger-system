const Decimal = require("decimal.js");

function decimalMoney(value) {
  const amount = new Decimal(value);
  if (!amount.isFinite()) throw new TypeError("money amount must be finite");
  return amount.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

function roundMoney(value) {
  return decimalMoney(value).toNumber();
}

function moneyToFixed(value) {
  return decimalMoney(value).toFixed(2);
}

module.exports = { roundMoney, moneyToFixed };
