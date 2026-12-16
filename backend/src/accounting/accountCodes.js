// Single source of truth for the chart-of-accounts codes used by postings.
// The same codes are seeded in db/migrations/002_deductions_net_engine.sql.
// Change a mapping here (and the seed) in one place after accountant review.
const ACCOUNT_CODES = Object.freeze({
  CASH: "1000",
  TRADER_RECEIVABLE: "1100",
  PURCHASER_RECEIVABLE: "1200",
  TRADER_PAYABLE: "2000",
  LABOR_CHARGES_PAYABLE: "2100",
  FREIGHT_PAYABLE: "2200",
  MARKET_FEE_PAYABLE: "2300",
  GOODS_SOLD: "4000",
  COMMISSION_INCOME: "4100",
  GOODS_PURCHASED: "5000",
  INAYAT_SALE: "5200",
  DISCOUNT_ALLOWED: "6100",
});

const DIRECTIONS = Object.freeze({
  PAYABLE: "payable_to_trader",
  RECEIVABLE: "receivable_from_trader",
});

module.exports = { ACCOUNT_CODES, DIRECTIONS };
