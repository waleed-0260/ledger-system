import { LABELS, LABELS_PROPOSED, type LabelKey } from "./labels";

type LabelMode = "both" | "en" | "ur";

function getLabelMode(): LabelMode {
  const value = process.env.NEXT_PUBLIC_LABEL_MODE;
  return value === "en" || value === "both" ? value : "ur";
}

function getLabelPair(k: LabelKey): readonly [string, string] {
  const pair = (LABELS as Record<string, readonly [string, string]>)[k] ?? (LABELS_PROPOSED as Record<string, readonly [string, string]>)[k];
  if (!pair) {
    throw new Error(`Unknown label key: ${String(k)}`);
  }
  return pair;
}

export function biText(k: LabelKey): string {
  const [english, urdu] = getLabelPair(k);
  const mode = getLabelMode();
  if (mode === "en") return english;
  if (mode === "ur") return urdu;
  return `${english} / ${urdu}`;
}

export function Bi({
  k,
  layout = "inline",
}: {
  k: LabelKey;
  layout?: "inline" | "stacked";
}) {
  const [english, urdu] = getLabelPair(k);
  const mode = getLabelMode();

  if (mode === "en") {
    return (
      <span className="bi">
        <span className="bi-en">{english}</span>
      </span>
    );
  }

  if (mode === "ur") {
    return (
      <span className="bi">
        <span className="bi-ur" lang="ur" dir="rtl">
          {urdu}
        </span>
      </span>
    );
  }

  if (layout === "stacked") {
    return (
      <span className="bi bi-stacked">
        <span className="bi-en">{english}</span>
        <span className="bi-ur" lang="ur" dir="rtl">
          {urdu}
        </span>
      </span>
    );
  }

  return (
    <span className="bi">
      <span className="bi-en">{english}</span>
      <span className="bi-sep"> / </span>
      <span className="bi-ur" lang="ur" dir="rtl">
        {urdu}
      </span>
    </span>
  );
}

export const ledgerNames = new Map([
  ["Cash in Hand", "نقد رقم"],
  ["Trader Receivable", "تاجر سے قابل وصول رقم"],
  ["Purchaser Receivable", "خریدار سے قابل وصول رقم"],
  ["Trader Payable", "تاجر کو واجب الادا رقم"],
  ["Labor Charges Payable", "واجب الادا مزدوری"],
  ["Freight Payable", "واجب الادا کرایہ"],
  ["Market Fee Payable", "واجب الادا منڈی فیس"],
  ["Opening Balance Equity", "ابتدائی سرمایہ"],
  ["Goods Sold", "مال کی فروخت"],
  ["Commission Income", "کمیشن کی آمدنی"],
  ["Goods Purchased", "مال کی خرید"],
  ["Inayat Sale", "عنایت سیل"],
  ["Discount Allowed", "دی گئی رعایت"],
  ["Munshiana Income", "منشیانے کی آمدنی"],
  ["Rent Payable", "واجب الادا کرایہ"],
  ["Mazdoori Payable", "واجب الادا مزدوری"],
  ["Commission", "کمیشن"],
  ["Labor", "مزدوری"],
  ["Freight", "باربرداری"],
  ["Market Fee", "منڈی فیس"],
  ["Discount", "رعایت"],
  ["Mazdoori", "مزدوری"],
  ["Kiraya", "کرایہ"],
  ["Local Kiraya", "مقامی کرایہ"],
  ["Munshiana", "منشیانہ"],
  ["Rent", "کرایہ"],
]);

// Preserve custom names and keep stored account identifiers out of translations.
export function ledgerName(name: string | null | undefined) {
  if (!name) return "";
  const urdu = ledgerNames.get(name);
  const mode = getLabelMode();
  if (!urdu || mode === "en") return name;
  return mode === "ur" ? urdu : name + " / " + urdu;
}
