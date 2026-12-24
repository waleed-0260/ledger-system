import { createLetterhead } from "./letterhead";
import { LABELS, LABELS_PROPOSED } from "./i18n/labels";
import { ledgerNames } from "./i18n/bi";
import { reportLabels, type ReportLabelKey } from "./i18n/reports";

const translations = new Map<string, string>();
for (const [en, ur] of [...Object.values(LABELS_PROPOSED), ...Object.values(LABELS), ...ledgerNames]) {
  if (!ur) continue;
  translations.set(en, ur);
  translations.set(en + " / " + ur, ur);
}
for (const key of Object.keys(reportLabels.en) as ReportLabelKey[]) {
  translations.set(reportLabels.en[key], reportLabels.ur[key]);
}
const extra = {
  "PKR": "روپے", "Details": "تفصیل", "Naqad": "نقد", "Laga": "لگا",
  "All categories": "تمام مدات", "Bank": "بینک",
  "Grand total": "کل مجموعہ", "Daily totals": "روزانہ مجموعہ",
  "Paid to trader": "بیوپاری کو ادائیگی", "Received from trader": "بیوپاری سے وصولی",
  "All lines": "تمام اندراجات", "Reconciled": "حساب درست ہے", "Mismatch": "حساب میں فرق",
  "Payable": "واجب الادا", "Receivable": "قابل وصول", "Start": "آغاز", "Present": "آج",
  "Default payment type": "ادائیگی کا بنیادی طریقہ", "Active": "فعال", "Inactive": "غیر فعال",
  "Bill confirmed": "بل کی تصدیق", "Bill voided": "بل کالعدم", "Bill cancelled": "بل منسوخ",
  "Bill recalculated": "بل کا دوبارہ حساب", "Journal posted": "روزنامچے میں اندراج",
  "Journal reversed": "روزنامچے کا اندراج واپس", "Created": "نیا اندراج", "Updated": "ترمیم",
  "Deleted": "حذف شدہ", " (Reversal)": " (واپسی)", "All transaction types": "تمام اقسام",
  "cash": "نقد", "credit": "ادھار", "bank": "بینک", "bill": "بل", "manual": "دستی",
  "sale": "فروخت", "payment": "ادائیگی", "cash_received": "نقد وصولی", "opening": "ابتدائی بقایا",
  "partial_payment": "جزوی ادائیگی", "return": "واپسی", "adjustment": "درستگی",
  "confirmed": "تصدیق شدہ", "draft": "مسودہ", "cancelled": "منسوخ", "void": "کالعدم",
  "posted": "درج شدہ", "reversed": "واپس شدہ", "paid": "ادا شدہ", "unpaid": "غیر ادا شدہ",
  "partial": "جزوی ادائیگی", "overdue": "مدت گزر گئی", "to": "تا", "of": "از",
  "Total (": "کل (", "bills)": "بل)", "(Reversal)": "(واپسی)",
  "Six-day statement report hooks in here.": "چھ روزہ کھاتے کی تفصیل",
};
for (const [en, ur] of Object.entries(extra)) translations.set(en, ur);

export function printText(value: string) {
  const key = value.trim();
  if (!key) return value;
  const label = translations.get(key);
  if (label) return value.replace(key, label);
  if (/^-?PKR [\d,.]+$/.test(key)) return value.replace("PKR ", "") + " روپے";
  return value.replace(/^Bills \(/, "بل (").replace(/^Bill #/, "بل نمبر ")
    .replace(/^Auto-posted from bill /, "بل سے خودکار اندراج ")
    .replace(/^Opening balance for purchaser /, "خریدار کا ابتدائی بقایا ")
    .replace(/^([A-Za-z ]+) \/ ([\u0600-\u06ff ]+)$/, "$2");
}

// Print a separate snapshot so React's live inputs, language and query state
// remain untouched, including when the user cancels the print dialog.
export function installUrduPrint() {
  // Load before the synchronous beforeprint event, including Ctrl+P.
  const letterhead = createLetterhead();
  let copy: HTMLElement | undefined;
  function clear() {
    copy?.remove();
    copy = undefined;
    document.body.classList.remove("printing-urdu");
  }
  function prepare() {
    clear();
    const main = document.querySelector("main");
    if (!main) return;
    copy = main.cloneNode(true) as HTMLElement;
    copy.classList.add("urdu-print");
    copy.dir = "rtl";
    copy.lang = "ur";
    copy.querySelectorAll("td button").forEach(button => {
      const value = button.textContent?.trim() ?? "";
      if (/^-?PKR [\d,.]+$/.test(value)) button.replaceWith(value);
    });
    copy.querySelectorAll(".report-print-hide, .print\\:hidden, button, form, nav, svg, .bi-sep").forEach(el => el.remove());
    copy.querySelectorAll(".bi").forEach(el => {
      el.textContent = el.querySelector(".bi-ur")?.textContent ?? printText(el.textContent ?? "");
    });
    copy.querySelectorAll("details").forEach(el => { el.open = true; });
    copy.querySelectorAll("select").forEach(el => el.replaceWith(el.selectedOptions[0]?.textContent ?? ""));
    copy.querySelectorAll("input, textarea").forEach(el => {
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.replaceWith(el.value);
    });
    const nodes = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
    while (nodes.nextNode()) {
      const node = nodes.currentNode as Text;
      if (!node.parentElement?.closest("[data-print-verbatim]")) node.data = printText(node.data);
    }
    // A print table repeats its heading on each sheet and keeps space for it.
    const sheet = document.createElement("table");
    sheet.className = "print-sheet";
    sheet.createTHead().insertRow().insertCell().append(letterhead);
    const content = sheet.createTBody().insertRow().insertCell();
    content.append(...Array.from(copy.childNodes));
    copy.append(sheet);
    document.body.append(copy);
    document.body.classList.add("printing-urdu");
  }
  window.addEventListener("beforeprint", prepare);
  window.addEventListener("afterprint", clear);
  return () => {
    clear();
    window.removeEventListener("beforeprint", prepare);
    window.removeEventListener("afterprint", clear);
  };
}
