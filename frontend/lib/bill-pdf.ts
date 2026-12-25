import { createLetterhead } from "./letterhead";
import { jsPDF } from "jspdf";
import type { BillDetail } from "@/lib/api/types";
import { displayDecimal, formatDate, formatPKR } from "./format";
import { ledgerNames } from "./i18n/bi";

const units: Record<string, string> = {
  kg: "کلو", kgs: "کلو", kilogram: "کلو", nag: "نگ", nags: "نگ",
  bag: "بوری", bags: "بوریاں", box: "ڈبہ", boxes: "ڈبے", crate: "کریٹ",
  crates: "کریٹ", piece: "عدد", pieces: "عدد", pcs: "عدد", dozen: "درجن",
  maund: "من", ton: "ٹن", sack: "بوری", packet: "پیکٹ",
};
const statusLabels: Record<string, string> = {
  confirmed: "تصدیق شدہ", draft: "مسودہ", cancelled: "منسوخ", void: "کالعدم",
};

function traderName(bill: BillDetail): string {
  return `${bill.trader.name}${bill.trader.marka ? ` (${bill.trader.marka})` : ""}`;
}

function money(value: string) {
  return "\u2066" + formatPKR(value) + "\u2069";
}

// Canvas uses the browser's Urdu shaping and bidi engine. jsPDF's standard
// Latin fonts cannot position joined Urdu glyphs or mixed phone numbers.
export async function buildBillPdf(bill: BillDetail) {
  const letterhead = createLetterhead();
  await letterhead.decode();
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-urdu").trim()
    || '"Noto Naskh Arabic", serif';
  await document.fonts.load("16px " + family, "بیوپاری کی تفصیل");
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  doc.setProperties({ title: "بل " + bill.bill_no, creator: "حسابات" });
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  const margin = 32;
  const width = w - 2 * margin;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w * 3);
  canvas.height = Math.ceil(h * 3);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("بل کی پی ڈی ایف نہیں بن سکی۔");
  ctx.scale(3, 3);
  const ink = "#142738";
  const green = "#075d48";
  const muted = "#445567";
  let y = 0;
  let page = 0;

  function rect(top: number, height: number, color: string) {
    ctx!.fillStyle = color;
    ctx!.fillRect(margin, top, width, height);
  }
  function font(size: number, bold = false) {
    ctx!.font = (bold ? "bold " : "") + size + "px " + family;
  }
  function text(value: string, x: number, top: number, max: number, size = 12,
                color = ink, bold = false, left = false) {
    font(size, bold);
    ctx!.direction = /[\u0600-\u06ff]/.test(value) ? "rtl" : "ltr";
    ctx!.textAlign = left ? "left" : "right";
    ctx!.textBaseline = "middle";
    ctx!.fillStyle = color;
    ctx!.fillText(value, x, top, max);
  }
  function wrap(value: string, max: number) {
    font(12);
    const lines: string[] = [];
    for (const paragraph of value.split(/\r?\n/)) {
      let line = "";
      for (const word of paragraph.trim().split(/\s+/)) {
        const next = line ? line + " " + word : word;
        if (line && ctx!.measureText(next).width > max) {
          lines.push(line);
          line = word;
        } else line = next;
        if (ctx!.measureText(line).width > max) {
          const chars = Array.from(line);
          line = "";
          for (const ch of chars) {
            if (ctx!.measureText(line + ch).width > max) {
              lines.push(line);
              line = "";
            }
            line += ch;
          }
        }
      }
      lines.push(line);
    }
    return lines;
  }
  function begin() {
    page++;
    ctx!.fillStyle = "#fff";
    ctx!.fillRect(0, 0, w + 1, h + 1);
    const headerHeight = width * letterhead.naturalHeight / letterhead.naturalWidth;
    ctx!.drawImage(letterhead, margin, 18, width, headerHeight);
    ctx!.save();
    ctx!.translate(0, headerHeight);
    rect(21, 2, green);
    text("بل", w - margin, 45, 60, 23, green, true);
    text(bill.bill_no, margin, 45, width - 80, 15, ink, true, true);
    text("تاریخ  " + formatDate(bill.bill_date), w - margin, 68, 190, 12, muted);
    text("حالت  " + (statusLabels[bill.status] ?? bill.status), margin, 68, 220, 12, muted, false, true);
    rect(82, 0.7, "#c7d4da");
    ctx!.restore();
    y = headerHeight + 89;
  }
  function finish() {
    rect(h - 43, 0.6, "#c7d4da");
    text("صفحہ " + page, w - margin, h - 25, 95, 11, muted);
    text("تاریخِ اجرا  " + formatDate(new Date().toISOString()), margin, h - 25, 220, 11, muted, false, true);
    if (page > 1) doc.addPage();
    doc.addImage(canvas.toDataURL("image/jpeg", 0.96), "JPEG", 0, 0, w, h);
  }
  function space(height: number) {
    if (y + height <= h - 54) return false;
    finish();
    begin();
    return true;
  }
  function field(label: string, value: string) {
    for (const [i, line] of wrap(value, width - 110).entries()) {
      space(22);
      if (!i) text(label, w - margin, y + 11, 95, 12, green, true);
      text(line, w - margin - 105, y + 11, width - 110);
      y += 22;
    }
  }
  function table(title: string, headings: string[], widths: number[], rows: string[][]) {
    function header() {
      text(title, w - margin, y + 14, width, 15, green, true);
      y += 29;
      rect(y, 26, green);
      let right = w - margin;
      headings.forEach((label, i) => {
        text(label, right - 6, y + 13, widths[i] - 12, 12, "#fff", true);
        right -= widths[i];
      });
      y += 26;
    }
    space(85);
    header();
    rows.forEach((row, index) => {
      const cells = row.map((v, i) => wrap(v, widths[i] - 12));
      const count = Math.max(...cells.map(c => c.length));
      if (space(Math.min(580, count * 20 + 6))) header();
      for (let n = 0; n < count; n++) {
        if (space(26)) header();
        const height = n === count - 1 ? 26 : 20;
        if (index % 2 === 0) rect(y, height, "#f0f6f5");
        let right = w - margin;
        cells.forEach((cell, i) => {
          text(cell[n] ?? "", right - 6, y + height / 2, widths[i] - 12);
          right -= widths[i];
        });
        y += height;
      }
    });
    y += 8;
  }
  begin();
  field("بیوپاری", traderName(bill));
  field("بیوپاری کا کوڈ", bill.trader.trader_code);
  field("فون نمبر", bill.trader.phone || "—");
  if (bill.vehicle_id) field("گاڑی", [bill.vehicle?.vehicle_number, bill.vehicle?.marka].filter(Boolean).join(" / ") || "—");
  field("لین دین", bill.direction === "payable_to_trader" ? "بیوپاری کو واجب الادا رقم" : "بیوپاری سے قابل وصول رقم");
  table("مال کی تفصیل", ["جنس", "مقدار", "اکائی", "ریٹ", "رقم"], [width - 372, 69, 57, 116, 130],
    bill.items.map(i => [i.item_name, displayDecimal(i.quantity), units[i.unit?.toLowerCase() ?? ""] ?? i.unit ?? "—",
      money(i.rate_with_inayat ?? i.rate), money(i.displayed_sales_amount)]));
  if (bill.deductions.length) {
    table("کٹوتیاں", ["مد", "طریقہ", "شرح یا رقم", "نوٹ", "رقم"], [111, 69, 86, width - 396, 130],
      bill.deductions.map(d => [ledgerNames.get(d.type_name) ?? d.type_name,
        d.calc_method === "percent" ? "فیصد" : "مقررہ", displayDecimal(d.value), d.note || "—", money(d.amount)]));
  }
  function total(label: string, value: string, strong = false) {
    if (strong) rect(y, 28, "#dff3eb");
    text(label, w - margin - 6, y + 14, 245, 13, green, true);
    text(money(value), margin + 6, y + 14, 250, 13, ink, strong, true);
    y += 28;
  }
  space(bill.due ? 140 : 84);
  total("کل رقم", bill.displayed_sales_total);
  total("کل کٹوتیاں", bill.total_deductions);
  total("صافی رقم", bill.net_amount, true);
  if (bill.due) {
    total("ادائیگی رقم", bill.due.paid_amount);
    total("بقایا رقم", bill.due.outstanding_amount);
  }
  if (bill.notes) field("نوٹ", bill.notes);
  finish();
  return doc;
}

export async function billPdfBlob(bill: BillDetail): Promise<Blob> {
  return (await buildBillPdf(bill)).output("blob");
}

export function billPdfFileName(bill: BillDetail): string {
  const billNo = bill.bill_no.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return `بل-${billNo || bill.id}.pdf`;
}

export function billWhatsAppMessage(bill: BillDetail): string {
  const lines = [
    `بل ${bill.bill_no}`,
    `بیوپاری: ${traderName(bill)}`,
    `تاریخ: ${formatDate(bill.bill_date)}`,
    `صافی رقم: ${money(bill.net_amount)}`,
  ];
  if (bill.due) {
    lines.push(`بقایا رقم: ${money(bill.due.outstanding_amount)}`);
  }
  return lines.join("\n");
}

export function whatsappNumber(phone: string | null | undefined): string {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("92")) return digits;
  if (digits.startsWith("0")) return `92${digits.slice(1)}`;
  return `92${digits}`;
}

export function whatsappShareUrl(bill: BillDetail): string {
  const phone = whatsappNumber(bill.trader.phone);
  const text = encodeURIComponent(billWhatsAppMessage(bill));
  return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}
