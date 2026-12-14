const LAAGA_CONFIG = Object.freeze({
  DEFAULT_RATE: "10.00",
  DEFAULT_UNIT: "nag",
  UNIT_OPTIONS: Object.freeze(["nag", "kg", "gram", "crate", "bag"]),
  UNIT_ALIASES: Object.freeze({
    nag: Object.freeze(["nag", "nags"]),
    kg: Object.freeze(["kg", "kilogram", "kilograms"]),
    gram: Object.freeze(["gram", "grams", "g"]),
    crate: Object.freeze(["crate", "crates"]),
    bag: Object.freeze(["bag", "bags"]),
  }),
});

module.exports = { LAAGA_CONFIG };
