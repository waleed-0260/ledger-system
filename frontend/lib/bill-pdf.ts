import { jsPDF } from "jspdf";
import type { BillDetail } from "@/lib/api/types";
import { formatDate, formatPKR } from "./format";

type PdfDoc = jsPDF;

type Column = {
  label: string;
  x: number;
  width: number;
  align?: "left" | "right";
};

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 40;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const PAGE_BOTTOM = PAGE_HEIGHT - MARGIN;

function traderName(bill: BillDetail): string {
  return `${bill.trader.name}${bill.trader.marka ? ` (${bill.trader.marka})` : ""}`;
}

function safeText(value: string | null | undefined): string {
  return String(value ?? "-")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim() || "-";
}

function wrapped(doc: PdfDoc, value: string | null | undefined, width: number): string[] {
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  const result = doc.splitTextToSize(safeText(value), width - 10);
  return Array.isArray(result) ? result : [String(result)];
}

function ensureSpace(doc: PdfDoc, y: number, height: number): number {
  if (y + height > PAGE_BOTTOM) {
    doc.addPage();
    return MARGIN + 16;
  }
  return y;
}

function drawHeader(doc: PdfDoc, bill: BillDetail): number {
  doc.setFillColor(16, 185, 129);
  doc.rect(0, 0, PAGE_WIDTH, 8, "F");

  doc.setTextColor(17, 24, 39);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  doc.text("BILL", MARGIN, 50);

  doc.setFontSize(12);
  doc.text(safeText(bill.bill_no), PAGE_WIDTH - MARGIN, 50, { align: "right" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(107, 114, 128);
  doc.text(`Status: ${bill.status.toUpperCase()}`, MARGIN, 68);
  doc.text(`Date: ${formatDate(bill.bill_date)}`, PAGE_WIDTH - MARGIN, 68, {
    align: "right",
  });

  doc.setDrawColor(229, 231, 235);
  doc.line(MARGIN, 80, PAGE_WIDTH - MARGIN, 80);
  return 100;
}

function drawInfoBlock(doc: PdfDoc, bill: BillDetail, y: number): number {
  const columnWidth = CONTENT_WIDTH / 2;
  const rows = [
    ["TRADER", traderName(bill)],
    ["TRADER CODE", bill.trader.trader_code],
    ["PHONE", bill.trader.phone ?? "-"],
    [
      bill.vehicle_id ? "VEHICLE" : "PURCHASER",
      bill.vehicle_id
        ? `${bill.vehicle?.vehicle_number ?? "-"}${bill.vehicle?.marka ? ` / ${bill.vehicle.marka}` : ""}`
        : bill.purchaser_name ?? "-",
    ],
  ];

  let cursor = y;
  for (const [name, value] of rows) {
    const lines = wrapped(doc, value, columnWidth - 4);
    const height = Math.max(12, lines.length * 12 + 4);
    cursor = ensureSpace(doc, cursor, height);

    doc.setTextColor(107, 114, 128);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text(name, MARGIN, cursor);

    doc.setTextColor(17, 24, 39);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    lines.forEach((line, index) => {
      doc.text(line, MARGIN, cursor + 12 + index * 12);
    });

    cursor += height + 12;
  }

  const directionY = ensureSpace(doc, cursor, 28);
  doc.setTextColor(107, 114, 128);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("DIRECTION", MARGIN, directionY);
  doc.setTextColor(17, 24, 39);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(
    bill.direction === "payable_to_trader" ? "Payable to trader" : "Receivable from trader",
    MARGIN,
    directionY + 12
  );

  return directionY + 28;
}

function drawTableHeader(doc: PdfDoc, columns: Column[], y: number): number {
  doc.setFillColor(243, 244, 246);
  doc.rect(MARGIN, y, CONTENT_WIDTH, 22, "F");
  doc.setTextColor(75, 85, 99);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);

  for (const column of columns) {
    const x = column.align === "right" ? column.x + column.width - 6 : column.x + 6;
    doc.text(column.label.toUpperCase(), x, y + 14, {
      align: column.align ?? "left",
    });
  }
  return y + 22;
}

function drawTableRow(
  doc: PdfDoc,
  columns: Column[],
  cells: Array<string | null | undefined>,
  y: number
): number {
  const wrappedCells = columns.map((column, index) =>
    wrapped(doc, cells[index], column.width)
  );
  const height = Math.max(...wrappedCells.map((lines) => lines.length)) * 12 + 10;
  const start = ensureSpace(doc, y, height);

  doc.setTextColor(17, 24, 39);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  wrappedCells.forEach((lines, index) => {
    const column = columns[index];
    const x = column.align === "right" ? column.x + column.width - 6 : column.x + 6;
    lines.forEach((line, lineIndex) => {
      doc.text(line, x, start + 16 + lineIndex * 12, {
        align: column.align ?? "left",
      });
    });
  });

  doc.setDrawColor(229, 231, 235);
  doc.line(MARGIN, start + height, PAGE_WIDTH - MARGIN, start + height);
  return start + height;
}

function drawSectionTitle(doc: PdfDoc, title: string, y: number): number {
  const start = ensureSpace(doc, y, 28);
  doc.setTextColor(17, 24, 39);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(title, MARGIN, start + 12);
  return start + 22;
}

function drawTotalRow(
  doc: PdfDoc,
  label: string,
  value: string,
  y: number,
  emphasis = false
): number {
  const height = emphasis ? 30 : 22;
  const start = ensureSpace(doc, y, height);
  doc.setFont("helvetica", emphasis ? "bold" : "normal");
  doc.setFontSize(emphasis ? 12 : 10);
  doc.setTextColor(emphasis ? 5 : 75, emphasis ? 150 : 85, emphasis ? 105 : 99);
  doc.text(label, PAGE_WIDTH - MARGIN - 170, start + 14);
  doc.text(value, PAGE_WIDTH - MARGIN, start + 14, { align: "right" });
  return start + height;
}

export function buildBillPdf(bill: BillDetail): PdfDoc {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  let y = drawHeader(doc, bill);
  y = drawInfoBlock(doc, bill, y);

  y = drawSectionTitle(doc, "Items", y);
  const itemColumns: Column[] = [
    { label: "Item", x: MARGIN, width: 210 },
    { label: "Qty", x: MARGIN + 210, width: 55, align: "right" },
    { label: "Unit", x: MARGIN + 265, width: 50 },
    { label: "Rate", x: MARGIN + 315, width: 85, align: "right" },
    { label: "Amount", x: MARGIN + 400, width: 115, align: "right" },
  ];
  y = drawTableHeader(doc, itemColumns, y);
  for (const item of bill.items) {
    const itemNote = item.payment_type
      ? `${item.payment_type}${item.purchaser_id ? ` #${item.purchaser_id}` : ""}`
      : "";
    const name = itemNote ? `${item.item_name} (${itemNote})` : item.item_name;
    y = drawTableRow(
      doc,
      itemColumns,
      [name, item.quantity, item.unit ?? "-", formatPKR(item.rate), formatPKR(item.amount)],
      y
    );
  }
  y += 14;

  if (bill.deductions.length > 0) {
    y = drawSectionTitle(doc, "Deductions", y);
    const deductionColumns: Column[] = [
      { label: "Type", x: MARGIN, width: 145 },
      { label: "Method", x: MARGIN + 145, width: 65 },
      { label: "Value", x: MARGIN + 210, width: 70, align: "right" },
      { label: "Note", x: MARGIN + 280, width: 135 },
      { label: "Amount", x: MARGIN + 415, width: 100, align: "right" },
    ];
    y = drawTableHeader(doc, deductionColumns, y);
    for (const deduction of bill.deductions) {
      y = drawTableRow(
        doc,
        deductionColumns,
        [
          deduction.type_name,
          deduction.calc_method,
          deduction.value,
          deduction.note ?? "-",
          formatPKR(deduction.amount),
        ],
        y
      );
    }
    y += 14;
  }

  if (bill.inayat_sale_enabled) {
    y = drawSectionTitle(doc, "Sales Breakdown", y);
    y = drawTotalRow(doc, "Actual sales", formatPKR(bill.actual_sales_total), y);
    y = drawTotalRow(doc, "Inayat sale", formatPKR(bill.inayat_sale_total), y);
    y = drawTotalRow(doc, "Gross shown to trader", formatPKR(bill.displayed_sales_total), y);
  } else {
    y = drawTotalRow(doc, "Gross amount", formatPKR(bill.gross_amount), y);
  }

  y = drawTotalRow(doc, "Total deductions", formatPKR(bill.total_deductions), y);
  y = drawTotalRow(doc, "Net amount", formatPKR(bill.net_amount), y, true);

  if (bill.due) {
    y += 8;
    y = drawTotalRow(doc, "Paid", formatPKR(bill.due.paid_amount), y);
    y = drawTotalRow(doc, "Outstanding", formatPKR(bill.due.outstanding_amount), y);
  }

  if (bill.purchaser_collection) {
    y += 8;
    y = drawTotalRow(
      doc,
      "Purchaser paid",
      formatPKR(bill.purchaser_collection.paid_amount),
      y
    );
    y = drawTotalRow(
      doc,
      "Purchaser outstanding",
      formatPKR(bill.purchaser_collection.outstanding_amount),
      y
    );
  }

  if (bill.vehicle_id) {
    y += 8;
    y = drawTotalRow(doc, "Cash sales", formatPKR(bill.cash_sales_total), y);
    y = drawTotalRow(doc, "Credit sales", formatPKR(bill.credit_sales_total), y);
  }

  if (bill.notes) {
    const start = ensureSpace(doc, y + 8, 40);
    doc.setTextColor(107, 114, 128);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(wrapped(doc, `Notes: ${bill.notes}`, CONTENT_WIDTH), MARGIN, start + 12);
    y = start + 34;
  }

  const pageCount = doc.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setTextColor(156, 163, 175);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(`${bill.bill_no}  |  Page ${page} of ${pageCount}`, MARGIN, PAGE_HEIGHT - 20);
    doc.text(
      `Generated ${formatDate(new Date().toISOString())}`,
      PAGE_WIDTH - MARGIN,
      PAGE_HEIGHT - 20,
      { align: "right" }
    );
  }

  return doc;
}

export function billPdfBlob(bill: BillDetail): Blob {
  return buildBillPdf(bill).output("blob");
}

export function billPdfFileName(bill: BillDetail): string {
  const billNo = bill.bill_no.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return `bill-${billNo || bill.id}.pdf`;
}

export function billWhatsAppMessage(bill: BillDetail): string {
  const lines = [
    `Bill ${bill.bill_no}`,
    `Trader: ${traderName(bill)}`,
    `Date: ${formatDate(bill.bill_date)}`,
    `Net amount: ${formatPKR(bill.net_amount)}`,
  ];
  if (bill.due) {
    lines.push(`Outstanding: ${formatPKR(bill.due.outstanding_amount)}`);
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
