// Formats a NUMERIC money string for display without doing float arithmetic.
// Values arrive from the API with 2 decimal places; grouping is done textually.
export function formatPKR(value: string | null | undefined): string {
  const raw = (value ?? "").trim();
  if (!raw) return "0";

  const negative = raw.startsWith("-");
  const unsigned = negative ? raw.slice(1) : raw;
  const [intPartRaw = "0", fracPartRaw = ""] = unsigned.split(".");

  const intPart = intPartRaw.replace(/^0+(?=\d)/, "") || "0";
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const frac = (fracPartRaw + "00").slice(0, 2);

  const sign = negative && (intPart !== "0" || frac !== "00") ? "-" : "";
  return sign + grouped + (frac === "00" ? "" : "." + frac);
}

// Keep unit precision and ungrouped input values. Only drop an all-zero fraction.
export function displayDecimal(value: string | number | null | undefined): string {
  return String(value ?? "").replace(/^(-?\d+)\.0+$/, "$1");
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "-";
  return value.slice(0, 10);
}
