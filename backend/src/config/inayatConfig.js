// Single, canonical Inayat settings object. Move to a DB settings table later;
// nothing else in the codebase should hardcode these choices.
const INAYAT_CONFIG = Object.freeze({
  ENTRY_METHODS: Object.freeze(["per_unit", "percent", "fixed_total"]),
  DEFAULT_METHOD: "per_unit",
  COMMISSION_BASIS: "displayed", // 'displayed' | 'actual'
  PRINT_RATE_MODE: "displayed", // 'displayed' | 'actual'
  MONEY_DP: 2,
  RATE_DP: 4,
});

module.exports = { INAYAT_CONFIG };
