"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import {
  addDeduction,
  addItem,
  confirmBill,
  deleteDeduction,
  deleteItem,
  getBill,
  getBillHistory,
  getPostingPreview,
  getPurchaserSummary,
  recalculate,
  updateBill,
  updateDeduction,
  updateItem,
  updateInayat,
  applyInayatToAll,
  voidBill,
  type UpdateDeductionInput,
  type UpdateItemInput,
} from "@/lib/api/bills";
import { listDeductionTypes } from "@/lib/api/deductions";
import type { Purchaser } from "@/lib/api/purchasers";
import { listStockProducts } from "@/lib/api/stock";
import { ApiError } from "@/lib/api/client";
import { reversePayment, setDueDate } from "@/lib/api/payments";
import type {
  BillDetail,
  BillDeduction,
  BillDirection,
  BillDue,
  BillItem,
  BillWriteResult,
  BillPurchaserSummaryRow,
  CalcMethod,
  DeductionType,
  Payment,
  PostingPreview,
  PostingPreviewLine,
  InayatMethod,
} from "@/lib/api/types";
import { formatDate, formatPKR } from "@/lib/format";
import { Bi, biText } from "@/lib/i18n/bi";
import type { LabelKey } from "@/lib/i18n/labels";
import { StatusBadge } from "./status-badge";
import { Modal } from "./modal";
import { Pill } from "./primitives";
import { RecordPaymentModal } from "./record-payment-modal";
import { PurchaserCombobox } from "./purchaser-combobox";
import { VehicleBillSalesSection } from "./vehicle-bill-sales-section";
import {
  btnDanger,
  btnPrimary,
  btnSecondary,
  card,
  cn,
  input,
  label,
} from "./ui";

function trimDecimal(value: string): string {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return "";
  const [intPart = "0", fracPart = ""] = trimmed.split(".");
  const int = intPart.replace(/^0+/, "") || "0";
  const frac = fracPart.replace(/0+$/, "");
  return frac ? `${int}.${frac}` : int;
}

function sameDecimal(a: string, b: string): boolean {
  return trimDecimal(a) === trimDecimal(b);
}

const BILL_UNIT_OPTIONS = [
  { code: "nag", labelKey: "unit.nag", quantityLabelKey: "unit.nags" },
  { code: "kg", labelKey: "unit.kg", quantityLabelKey: "unit.kgShort" },
  { code: "gram", labelKey: "unit.gram", quantityLabelKey: "unit.grams" },
  { code: "crate", labelKey: "unit.crate", quantityLabelKey: "unit.crates" },
  { code: "bag", labelKey: "unit.bag", quantityLabelKey: "unit.bags" },
] as const;

const BILL_UNIT_ALIASES: Record<string, readonly string[]> = {
  nag: ["nag", "nags"],
  kg: ["kg", "kilogram", "kilograms"],
  gram: ["gram", "grams", "g"],
  crate: ["crate", "crates"],
  bag: ["bag", "bags"],
};

function countBillUnit(items: BillItem[], unit: string): number {
  const aliases = BILL_UNIT_ALIASES[unit] ?? [unit];
  return items.reduce((total, item) => {
    if (!aliases.includes((item.unit ?? "").trim().toLowerCase())) return total;
    return total + Number(item.quantity);
  }, 0);
}

function directionLabel(direction: BillDirection): string {
  return biText(
    direction === "payable_to_trader"
      ? "billpage.weOweTrader"
      : "billpage.traderOwesUs"
  );
}

function shortDirection(direction: BillDirection): string {
  return biText(
    direction === "payable_to_trader" ? "amount.payable" : "amount.receivable"
  );
}

const DUE_STATUS_META: Record<
  BillDue["status"],
  { labelKey: LabelKey; tone: "success" | "muted" | "danger" | "warning" }
> = {
  open: { labelKey: "billpage.unpaid", tone: "warning" },
  partial: { labelKey: "billpage.partiallyPaid", tone: "warning" },
  settled: { labelKey: "billpage.fullyPaid", tone: "success" },
  void: { labelKey: "status.void", tone: "muted" },
};

function applyWriteResult(
  queryClient: QueryClient,
  id: string,
  result: BillWriteResult,
  removedItemId?: string
) {
  queryClient.setQueryData<BillDetail>(["bill", id], (old) => {
    if (!old) return old;

    let items = old.items;
    if (result.item) {
      const exists = items.some((it) => it.id === result.item?.id);
      items = exists
        ? items.map((it) => (it.id === result.item?.id ? result.item : it))
        : [...items, result.item];
    } else if (removedItemId) {
      items = items.filter((it) => it.id !== removedItemId);
    }

    return {
      ...old,
      items,
      gross_amount: result.bill.gross_amount,
      total_deductions: result.bill.total_deductions,
      net_amount: result.bill.net_amount,
      cash_sales_total: result.bill.cash_sales_total,
      credit_sales_total: result.bill.credit_sales_total,
      nags_sold_total: result.bill.nags_sold_total,
      actual_sales_total: result.bill.actual_sales_total,
      inayat_sale_total: result.bill.inayat_sale_total,
      displayed_sales_total: result.bill.displayed_sales_total,
      laaga_enabled: result.bill.laaga_enabled,
      laaga_rate: result.bill.laaga_rate,
      laaga_unit: result.bill.laaga_unit,
      laaga_amount: result.bill.laaga_amount,
      deductions: result.deductions,
      warnings: result.warnings ?? old.warnings,
    };
  });
  queryClient.invalidateQueries({ queryKey: ["bills"] });
}

function addMoneyStrings(left: string, right: string): string {
  function toCents(value: string): number {
    const [whole, fraction = ""] = value.split(".");
    return Number(whole || "0") * 100 + Number(fraction.padEnd(2, "0").slice(0, 2) || "0");
  }

  const cents = toCents(left) + toCents(right);
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

function confirmationPreviewLines(lines: PostingPreviewLine[]): PostingPreviewLine[] {
  const visible: PostingPreviewLine[] = [];
  const traderSales = new Map<string, PostingPreviewLine>();
  let salesDebit = "0.00";
  let salesCredit = "0.00";

  for (const line of lines) {
    if (line.is_memo) continue;

    if (
      line.entry_component === "ACTUAL_SALES" ||
      line.entry_component === "INAYAT_SALE"
    ) {
      if (line.trader_id) {
        const key = `${line.account_id}:${line.trader_id}`;
        const existing = traderSales.get(key);
        traderSales.set(
          key,
          existing
            ? {
                ...existing,
                debit: addMoneyStrings(existing.debit, line.debit),
                credit: addMoneyStrings(existing.credit, line.credit),
              }
            : line
        );
      } else {
        salesDebit = addMoneyStrings(salesDebit, line.debit);
        salesCredit = addMoneyStrings(salesCredit, line.credit);
      }
      continue;
    }

    visible.push(line);
  }

  if (salesDebit !== "0.00" || salesCredit !== "0.00") {
    visible.unshift({
      account_id: "sales",
      account_code: "",
      account_name: biText("sales.title"),
      trader_id: null,
      debit: salesDebit,
      credit: salesCredit,
      note: null,
      entry_component: null,
      is_memo: false,
      memo_amount: "0.00",
    });
  }

  return [...visible, ...traderSales.values()];
}

function BillSummary({
  bill,
  showInayatBreakdown = true,
}: {
  bill: BillDetail;
  showInayatBreakdown?: boolean;
}) {
  const showBreakdown = bill.inayat_sale_enabled && showInayatBreakdown;
  const negative = bill.net_amount.startsWith("-");
  const traderName = `${bill.trader.name}${bill.trader.marka ? ` (${bill.trader.marka})` : ""}`;
  const message = negative
    ? biText("billpage.deductionsExceedGross")
    : bill.direction === "payable_to_trader"
      ? `${biText("billpage.youWillOwe")} ${traderName} ${formatPKR(bill.net_amount)}`
      : `${traderName} ${biText("billpage.traderOwesYou")} ${formatPKR(bill.net_amount)}`;

  return (
    <div className="space-y-1.5 text-sm">
      {showBreakdown && (
        <>
          <div className="flex justify-between">
            <span className="text-zinc-500"><Bi k="billpage.actualSalesRate2" /></span>
            <span className="tabular-nums">{formatPKR(bill.actual_sales_total)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-zinc-500"><Bi k="billpage.inayatSale" /></span>
            <span className="tabular-nums">{formatPKR(bill.inayat_sale_total)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-zinc-500"><Bi k="billpage.grossShownToTrader" /></span>
            <span className="tabular-nums">{formatPKR(bill.displayed_sales_total)}</span>
          </div>
        </>
      )}
      {!showBreakdown && (
        <div className="flex justify-between">
          <span className="text-zinc-500"><Bi k="billpage.grossAmount" /></span>
          <span className="tabular-nums">{formatPKR(bill.gross_amount)}</span>
        </div>
      )}
      {bill.deductions.map((deduction) => (
        <div key={deduction.id} className="flex justify-between text-zinc-600 dark:text-zinc-300">
          <span>
            {deduction.type_name}
            {deduction.calc_method === "percent"
              ? ` (${trimDecimal(deduction.value)}%)`
              : ""}
          </span>
          <span className="tabular-nums">-{formatPKR(deduction.amount)}</span>
        </div>
      ))}
      <div className="flex justify-between border-t border-zinc-200 pt-1.5 dark:border-zinc-800">
        <span className="text-zinc-500"><Bi k="billpage.totalDeductions" /></span>
        <span className="tabular-nums">
          {formatPKR(bill.total_deductions)}
        </span>
      </div>
      <div
        className={cn(
          "flex items-baseline justify-between pt-1 font-semibold",
          negative && "text-red-600"
        )}
      >
        <span className="text-xs uppercase tracking-wide text-zinc-500">
          <Bi k="billpage.netAmount" />
        </span>
        <span className="text-2xl tabular-nums">
          {formatPKR(bill.net_amount)}
        </span>
      </div>
      <div className="flex justify-between border-t border-zinc-200 pt-1.5 text-zinc-600 dark:border-zinc-800 dark:text-zinc-300">
        <span><Bi k="billpage.laagaInternal" /></span>
        <span className="tabular-nums">{formatPKR(bill.laaga_amount)}</span>
      </div>
      {bill.due && (
        <>
          <div className="flex justify-between border-t border-zinc-200 pt-1.5 text-zinc-600 dark:border-zinc-800 dark:text-zinc-300">
            <span><Bi k="billpage.paid" /></span>
            <span className="tabular-nums">
              {formatPKR(bill.due.paid_amount)}
            </span>
          </div>
          <div className="flex justify-between font-semibold">
            <span className="text-zinc-500"><Bi k="billpage.outstanding" /></span>
            <span className="tabular-nums">
              {formatPKR(bill.due.outstanding_amount)}
            </span>
          </div>
        </>
      )}
      {bill.purchaser_collection && (
        <>
          <div className="flex justify-between border-t border-zinc-200 pt-1.5 text-zinc-600 dark:border-zinc-800 dark:text-zinc-300">
            <span><Bi k="billpage.purchaserPaid" /></span>
            <span className="tabular-nums">
              {formatPKR(bill.purchaser_collection.paid_amount)}
            </span>
          </div>
          <div className="flex justify-between font-semibold">
            <span className="text-zinc-500"><Bi k="billpage.purchaserOutstanding" /></span>
            <span className="tabular-nums">
              {formatPKR(bill.purchaser_collection.outstanding_amount)}
            </span>
          </div>
        </>
      )}
      <p className={cn("text-sm", negative ? "text-red-600" : "text-zinc-600 dark:text-zinc-300")}>
        {message}
      </p>
    </div>
  );
}

function ItemRow({
  billId,
  item,
  editable,
  onChanged,
}: {
  billId: string;
  item: BillItem;
  editable: boolean;
  onChanged: (result: BillWriteResult, removedId?: string) => void;
}) {
  const [name, setName] = useState(item.item_name);
  const [quantity, setQuantity] = useState(item.quantity);
  const [unit, setUnit] = useState(item.unit ?? "");
  const [rate, setRate] = useState(item.rate);
  const [error, setError] = useState<string | null>(null);

  const update = useMutation({
    mutationFn: (fields: UpdateItemInput) => updateItem(billId, item.id, fields),
    onSuccess: (result) => onChanged(result),
  });

  const remove = useMutation({
    mutationFn: () => deleteItem(billId, item.id),
    onSuccess: (result) => onChanged(result, item.id),
  });

  const dirty =
    name.trim() !== item.item_name ||
    !sameDecimal(quantity, item.quantity) ||
    unit.trim() !== (item.unit ?? "") ||
    !sameDecimal(rate, item.rate);

  async function save() {
    if (!dirty) return;
    setError(null);

    const fields: UpdateItemInput = {};
    if (name.trim() !== item.item_name) fields.item_name = name.trim();
    if (!sameDecimal(quantity, item.quantity)) fields.quantity = quantity.trim();
    if (unit.trim() !== (item.unit ?? "")) fields.unit = unit.trim() || null;
    if (!sameDecimal(rate, item.rate)) fields.rate = rate.trim();

    try {
      await update.mutateAsync(fields);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : biText("billpage.saveFailed"));
    }
  }

  async function onDelete() {
    if (!window.confirm(biText("billpage.confirmDelete").replace("{name}", item.item_name))) return;
    setError(null);
    try {
      await remove.mutateAsync();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : biText("billpage.deleteFailed"));
    }
  }

  const saving = update.isPending || remove.isPending;

  return (
    <>
      <tr className={cn(saving && "opacity-60")}>
        <td className="px-2 py-1">
          <input
            className={input}
            value={name}
            disabled={!editable}
            onChange={(e) => setName(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                save();
              }
            }}
          />
        </td>
        <td className="px-2 py-1">
          <input
            className={`${input} text-right tabular-nums`}
            inputMode="decimal"
            value={quantity}
            disabled={!editable}
            onChange={(e) => setQuantity(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                save();
              }
            }}
          />
        </td>
        <td className="px-2 py-1">
          <select
            className={input}
            value={unit}
            disabled={!editable || Boolean(item.product_id)}
            onChange={(e) => setUnit(e.target.value)}
            onBlur={save}
          >
            <option value="">{biText("billpage.selectUnit")}</option>
            {unit &&
              !BILL_UNIT_OPTIONS.some((option) => option.code === unit) && (
                <option value={unit}>{unit}</option>
              )}
            {BILL_UNIT_OPTIONS.map((option) => (
              <option key={option.code} value={option.code}>
                {biText(option.labelKey)}
              </option>
            ))}
          </select>
        </td>
        <td className="px-2 py-1">
          <input
            className={`${input} text-right tabular-nums`}
            inputMode="decimal"
            value={rate}
            disabled={!editable}
            onChange={(e) => setRate(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                save();
              }
            }}
          />
        </td>
        <td className="whitespace-nowrap px-2 py-1 text-right font-medium tabular-nums">
          {formatPKR(item.amount)}
        </td>
        <td className="whitespace-nowrap px-2 py-1 text-right">
          {editable && (
            <button
              type="button"
              className={btnDanger}
              disabled={saving}
              onClick={onDelete}
            >
              <Bi k="billpage.delete" layout="stacked" />
            </button>
          )}
        </td>
      </tr>
      {(error || dirty) && (
        <tr>
          <td colSpan={6} className="px-2 pb-1 text-xs">
            {error && <span className="text-red-600">{error}</span>}
            {!error && dirty && (
              <span className="text-amber-600"><Bi k="billpage.unsavedChanges" /></span>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

function NewItemRow({
  billId,
  onAdded,
}: {
  billId: string;
  onAdded: (result: BillWriteResult) => void;
}) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("");
  const [rate, setRate] = useState("");
  const [productId, setProductId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const stockProducts = useQuery({
    queryKey: ["stock-products", "bill-item-selector"],
    queryFn: () => listStockProducts({ page: 1, limit: 100 }),
  });

  const create = useMutation({
    mutationFn: () =>
      addItem(billId, {
        item_name: name.trim(),
        quantity: quantity.trim(),
        unit: unit.trim() || null,
        rate: rate.trim(),
        ...(productId ? { product_id: productId } : {}),
      }),
    onSuccess: (result) => {
      onAdded(result);
      setName("");
      setQuantity("");
      setUnit("");
      setRate("");
      setProductId("");
      setError(null);
      nameRef.current?.focus();
    },
  });

  async function submit() {
    if (!name.trim() || !quantity.trim() || !unit.trim() || !rate.trim()) {
      setError(biText("billpage.itemQtyUnitRateRequired"));
      return;
    }
    setError(null);
    try {
      await create.mutateAsync();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : biText("billpage.couldNotAddItem"));
    }
  }

  return (
    <>
      <tr className="bg-zinc-50/60 dark:bg-zinc-950/40">
        <td className="px-2 py-2">
          <select
            className={`${input} mb-1`}
            aria-label={`${biText("billpage.stockProduct")} (${biText("billpage.optional")})`}
            value={productId}
            onChange={(event) => {
              const selectedId = event.target.value;
              setProductId(selectedId);
              const product = stockProducts.data?.rows.find((row) => row.id === selectedId);
              if (product) {
                setName(product.name_en);
                setUnit(product.unit_code);
              }
            }}
          >
            <option value="">{biText("billpage.manualNonStock")}</option>
            {stockProducts.data?.rows.map((product) => (
              <option key={product.id} value={product.id}>{product.code} · {product.name_en}</option>
            ))}
          </select>
          <input
            ref={nameRef}
            className={input}
            placeholder={biText("billpage.itemName")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              }
            }}
          />
          {stockProducts.isError && <p className="mt-1 text-xs text-amber-700"><Bi k="billpage.productLookupUnavailable" /></p>}
        </td>
        <td className="px-2 py-2">
          <input
            className={`${input} text-right tabular-nums`}
            inputMode="decimal"
            placeholder="0"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              }
            }}
          />
        </td>
        <td className="px-2 py-2">
          <select
            className={input}
            value={unit}
            disabled={Boolean(productId)}
            onChange={(e) => setUnit(e.target.value)}
          >
            <option value="">{biText("billpage.selectUnit")}</option>
            {unit &&
              !BILL_UNIT_OPTIONS.some((option) => option.code === unit) && (
                <option value={unit}>{unit}</option>
              )}
            {BILL_UNIT_OPTIONS.map((option) => (
              <option key={option.code} value={option.code}>
                {biText(option.labelKey)}
              </option>
            ))}
          </select>
        </td>
        <td className="px-2 py-2">
          <input
            className={`${input} text-right tabular-nums`}
            inputMode="decimal"
            placeholder="0.00"
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              }
            }}
          />
        </td>
        <td className="px-2 py-2 text-right text-xs text-zinc-400"><Bi k="billpage.auto" /></td>
        <td className="px-2 py-2 text-right">
          <button
            type="button"
            className={btnSecondary}
            disabled={create.isPending}
            onClick={submit}
          >
            {create.isPending ? <Bi k="billpage.adding" layout="stacked" /> : <Bi k="billpage.addRow" layout="stacked" />}
          </button>
        </td>
      </tr>
      {error && (
        <tr>
          <td colSpan={6} className="px-2 pb-2 text-xs text-red-600">
            {error}
          </td>
        </tr>
      )}
    </>
  );
}

function LaagaSection({
  bill,
  editable,
}: {
  bill: BillDetail;
  editable: boolean;
}) {
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(bill.laaga_enabled);
  const [rate, setRate] = useState(bill.laaga_rate);
  const [unit, setUnit] = useState(bill.laaga_unit);
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () =>
      updateBill(bill.id, {
        laaga_enabled: enabled,
        laaga_rate: rate.trim(),
        laaga_unit: unit,
      }),
    onSuccess: (updated) => {
      setError(null);
      queryClient.setQueryData<BillDetail>(["bill", bill.id], (old) =>
        old ? { ...old, ...updated } : old
      );
      queryClient.invalidateQueries({ queryKey: ["bills"] });
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : biText("billpage.couldNotSaveLaaga"));
    },
  });

  const unitOption =
    BILL_UNIT_OPTIONS.find((option) => option.code === unit) ??
    BILL_UNIT_OPTIONS[0];
  const totalQuantity = countBillUnit(bill.items, unit);
  const numericRate = Number(rate);
  const previewAmount =
    enabled && Number.isFinite(numericRate)
      ? (totalQuantity * numericRate).toFixed(2)
      : "0.00";
  const dirty =
    enabled !== bill.laaga_enabled ||
    !sameDecimal(rate, bill.laaga_rate) ||
    unit !== bill.laaga_unit;

  return (
    <section className={`${card} p-4`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <h2 className="text-sm font-semibold"><Bi k="field.laaga" /></h2>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={enabled}
              disabled={!editable || save.isPending}
              onChange={(event) => setEnabled(event.target.checked)}
            />
            <Bi k="billpage.includeLaaga" />
          </label>
          <div className="text-sm text-zinc-600 dark:text-zinc-300">
            {enabled
              ? `${trimDecimal(totalQuantity.toFixed(3))} ${biText(unitOption.quantityLabelKey)} × Rs. ${trimDecimal(rate)} = ${formatPKR(previewAmount)}`
              : `${biText("billpage.excluded")} · ${formatPKR("0.00")}`}
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className={label} htmlFor={`laaga-unit-${bill.id}`}>
              <Bi k="billpage.laagaBasis" />
            </label>
            <select
              id={`laaga-unit-${bill.id}`}
              className={`${input} w-40`}
              disabled={!editable || !enabled || save.isPending}
              value={unit}
              onChange={(event) => setUnit(event.target.value)}
            >
              {BILL_UNIT_OPTIONS.map((option) => (
                <option key={option.code} value={option.code}>
                  {biText("billpage.perNagUnit").replace("{unit}", biText(option.labelKey))}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={label} htmlFor={`laaga-rate-${bill.id}`}>
              {biText("billpage.ratePer").replace("{unit}", biText(unitOption.labelKey))}
            </label>
            <input
              id={`laaga-rate-${bill.id}`}
              className={`${input} w-32 text-right tabular-nums`}
              type="number"
              min="0"
              step="0.01"
              value={rate}
              disabled={!editable || !enabled || save.isPending}
              onChange={(event) => setRate(event.target.value)}
            />
          </div>
          {editable && (
            <button
              type="button"
              className={btnSecondary}
              disabled={!dirty || !rate.trim() || save.isPending}
              onClick={() => save.mutate()}
            >
              {save.isPending ? <Bi k="billpage.saving" layout="stacked" /> : <Bi k="action.save" layout="stacked" />}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

function DeductionRow({
  billId,
  deduction,
  editable,
  onChanged,
}: {
  billId: string;
  deduction: BillDeduction;
  editable: boolean;
  onChanged: (result: BillWriteResult) => void;
}) {
  const [method, setMethod] = useState<CalcMethod>(deduction.calc_method);
  const [value, setValue] = useState(deduction.value);
  const [note, setNote] = useState(deduction.note ?? "");
  const [error, setError] = useState<string | null>(null);

  const update = useMutation({
    mutationFn: (fields: UpdateDeductionInput) =>
      updateDeduction(billId, deduction.id, fields),
    onSuccess: (result) => onChanged(result),
  });

  const remove = useMutation({
    mutationFn: () => deleteDeduction(billId, deduction.id),
    onSuccess: (result) => onChanged(result),
  });

  const dirty =
    method !== deduction.calc_method ||
    !sameDecimal(value, deduction.value) ||
    note.trim() !== (deduction.note ?? "");

  async function save() {
    if (!dirty) return;
    setError(null);
    const fields: UpdateDeductionInput = {};
    if (method !== deduction.calc_method) fields.calc_method = method;
    if (!sameDecimal(value, deduction.value)) fields.value = value.trim();
    if (note.trim() !== (deduction.note ?? "")) fields.note = note.trim() || null;
    try {
      await update.mutateAsync(fields);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : biText("billpage.saveFailed"));
    }
  }

  async function onDelete() {
    if (!window.confirm(biText("billpage.confirmRemove").replace("{name}", deduction.type_name))) return;
    setError(null);
    try {
      await remove.mutateAsync();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : biText("billpage.deleteFailed"));
    }
  }

  const saving = update.isPending || remove.isPending;

  return (
    <>
      <tr className={cn(saving && "opacity-60")}>
        <td className="whitespace-nowrap px-2 py-1 font-medium">
          {deduction.type_name}
        </td>
        <td className="px-2 py-1">
          <select
            className={input}
            value={method}
            disabled={!editable}
            onChange={(e) => {
              setMethod(e.target.value as CalcMethod);
            }}
            onBlur={save}
          >
            <option value="fixed">{biText("billpage.fixed")}</option>
            <option value="percent">{biText("billpage.percent")}</option>
          </select>
        </td>
        <td className="px-2 py-1">
          <input
            className={`${input} text-right tabular-nums`}
            inputMode="decimal"
            value={value}
            disabled={!editable}
            onChange={(e) => setValue(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                save();
              }
            }}
          />
        </td>
        <td className="whitespace-nowrap px-2 py-1 text-right font-medium tabular-nums">
          {formatPKR(deduction.amount)}
        </td>
        <td className="px-2 py-1">
          <input
            className={input}
            value={note}
            placeholder={biText("billpage.note")}
            disabled={!editable}
            onChange={(e) => setNote(e.target.value)}
            onBlur={save}
          />
        </td>
        <td className="whitespace-nowrap px-2 py-1 text-right">
          {editable && (
            <button
              type="button"
              className={btnDanger}
              disabled={saving}
              onClick={onDelete}
            >
              <Bi k="billpage.delete" layout="stacked" />
            </button>
          )}
        </td>
      </tr>
      {(error || dirty) && (
        <tr>
          <td colSpan={6} className="px-2 pb-1 text-xs">
            {error && <span className="text-red-600">{error}</span>}
            {!error && dirty && (
              <span className="text-amber-600"><Bi k="billpage.unsavedChanges" /></span>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

function NewDeductionRow({
  billId,
  types,
  onAdded,
}: {
  billId: string;
  types: DeductionType[];
  onAdded: (result: BillWriteResult) => void;
}) {
  const [typeId, setTypeId] = useState("");
  const [method, setMethod] = useState<CalcMethod>("fixed");
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: () =>
      addDeduction(billId, {
        deduction_type_id: typeId,
        calc_method: method,
        value: value.trim(),
        note: note.trim() || null,
      }),
    onSuccess: (result) => {
      onAdded(result);
      setTypeId("");
      setMethod("fixed");
      setValue("");
      setNote("");
      setError(null);
    },
  });

  function selectType(id: string) {
    setTypeId(id);
    const type = types.find((t) => t.id === id);
    if (type) {
      setMethod(type.default_calc_method);
      setValue(type.default_value ?? "");
    }
  }

  async function submit() {
    if (!typeId || !value.trim()) {
      setError(biText("billpage.selectType"));
      return;
    }
    setError(null);
    try {
      await create.mutateAsync();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : biText("billpage.couldNotAddDeduction"));
    }
  }

  return (
    <>
      <tr className="bg-zinc-50/60 dark:bg-zinc-950/40">
        <td className="px-2 py-2">
          <select
            className={input}
            value={typeId}
            onChange={(e) => selectType(e.target.value)}
          >
            <option value="">{biText("billpage.selectType")}</option>
            {types.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </select>
        </td>
        <td className="px-2 py-2">
          <select
            className={input}
            value={method}
            onChange={(e) => setMethod(e.target.value as CalcMethod)}
          >
            <option value="fixed">{biText("billpage.fixed")}</option>
            <option value="percent">{biText("billpage.percent")}</option>
          </select>
        </td>
        <td className="px-2 py-2">
          <input
            className={`${input} text-right tabular-nums`}
            inputMode="decimal"
            placeholder="0.00"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              }
            }}
          />
        </td>
        <td className="px-2 py-2 text-right text-xs text-zinc-400"><Bi k="billpage.auto" /></td>
        <td className="px-2 py-2">
          <input
            className={input}
            placeholder={biText("billpage.note")}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </td>
        <td className="px-2 py-2 text-right">
          <button
            type="button"
            className={btnSecondary}
            disabled={create.isPending}
            onClick={submit}
          >
            {create.isPending ? <Bi k="billpage.adding" layout="stacked" /> : <Bi k="billpage.addRow" layout="stacked" />}
          </button>
        </td>
      </tr>
      {error && (
        <tr>
          <td colSpan={6} className="px-2 pb-2 text-xs text-red-600">
            {error}
          </td>
        </tr>
      )}
    </>
  );
}

function AccountingTab({ bill }: { bill: BillDetail }) {
  const entry = bill.journal_entry;
  if (!entry) {
    return (
      <p className="text-sm text-zinc-500"><Bi k="billpage.noJournal" /></p>
    );
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="font-mono text-xs text-zinc-500">{entry.entry_no}</span>
        <span className="text-zinc-500">{formatDate(entry.entry_date)}</span>
        <span className="text-zinc-500">{entry.description}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
              <th className="px-2 py-2 font-medium"><Bi k="billpage.account" layout="stacked" /></th>
              <th className="px-2 py-2 font-medium"><Bi k="billpage.note" layout="stacked" /></th>
              <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.debit" layout="stacked" /></th>
              <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.credit" layout="stacked" /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {entry.lines.map((line) => (
              <tr key={line.id}>
                <td className="px-2 py-2">
                  <span className="font-mono text-xs text-zinc-500">
                    {line.account_code}
                  </span>{" "}
                  {line.account_name}
                  {line.trader_id ? (
                    <span className="ml-2 text-xs text-zinc-400">
                      trader #{line.trader_id}
                    </span>
                  ) : null}
                </td>
                <td className="px-2 py-2 text-zinc-500">{line.line_note ?? "-"}</td>
                <td className="px-2 py-2 text-right tabular-nums">
                  {formatPKR(line.debit)}
                </td>
                <td className="px-2 py-2 text-right tabular-nums">
                  {formatPKR(line.credit)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function HistoryTab({ billId }: { billId: string }) {
  const { data, isPending, isError } = useQuery({
    queryKey: ["bill", billId, "history"],
    queryFn: () => getBillHistory(billId),
  });

  if (isPending) {
    return <p className="text-sm text-zinc-500"><Bi k="billpage.loadingHistory" /></p>;
  }
  if (isError || !data) {
    return <p className="text-sm text-red-600"><Bi k="billpage.historyLoadError" /></p>;
  }
  if (data.length === 0) {
    return <p className="text-sm text-zinc-500"><Bi k="billpage.noHistory" /></p>;
  }

  return (
    <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
      {data.map((row) => (
        <details key={row.id} className="py-2">
          <summary className="flex cursor-pointer items-center justify-between gap-3 text-sm">
            <span>
              <span className="font-medium capitalize">{row.action}</span>{" "}
              <span className="text-zinc-500">{row.entity_type}</span>
            </span>
            <span className="text-xs text-zinc-500">
              {formatDate(row.created_at)}
            </span>
          </summary>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <div>
              <div className={label}><Bi k="billpage.before" /></div>
              <pre className="max-h-48 overflow-auto rounded bg-zinc-50 p-2 text-xs dark:bg-zinc-950">
                {row.old_data ? JSON.stringify(row.old_data, null, 2) : "-"}
              </pre>
            </div>
            <div>
              <div className={label}><Bi k="billpage.after" /></div>
              <pre className="max-h-48 overflow-auto rounded bg-zinc-50 p-2 text-xs dark:bg-zinc-950">
                {row.new_data ? JSON.stringify(row.new_data, null, 2) : "-"}
              </pre>
            </div>
          </div>
        </details>
      ))}
    </div>
  );
}

function DueStat({
  label: statLabel,
  value,
  emphasis,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
}) {
  return (
    <div className="rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
      <div className="text-xs uppercase tracking-wide text-zinc-500">
        {statLabel}
      </div>
      <div
        className={cn(
          "mt-1 tabular-nums",
          emphasis ? "text-lg font-semibold" : "font-medium"
        )}
      >
        {formatPKR(value)}
      </div>
    </div>
  );
}

function DueDateEditor({
  billId,
  due,
  disabled,
}: {
  billId: string;
  due: BillDue;
  disabled: boolean;
}) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState(
    due.due_date ? due.due_date.slice(0, 10) : ""
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setValue(due.due_date ? due.due_date.slice(0, 10) : "");
  }, [due.due_date]);

  const save = useMutation({
    mutationFn: () => setDueDate(billId, value || null),
    onSuccess: (updated) => {
      setError(null);
      queryClient.setQueryData<BillDetail>(["bill", billId], (old) =>
        old ? { ...old, due: updated } : old
      );
      queryClient.invalidateQueries({ queryKey: ["dues"] });
    },
    onError: (err) => {
      setError(
        err instanceof ApiError ? err.message : biText("billpage.couldNotSaveDueDate")
      );
    },
  });

  const dirty = (due.due_date ? due.due_date.slice(0, 10) : "") !== value;

  return (
    <div>
      <div className={label}><Bi k="billpage.dueDate" /></div>
      <div className="flex items-center gap-2">
        <div className="w-44">
          <input
            type="date"
            className={input}
            value={value}
            disabled={disabled || save.isPending}
            onChange={(e) => setValue(e.target.value)}
          />
        </div>
        <button
          type="button"
          className={btnSecondary}
          disabled={!dirty || save.isPending || disabled}
          onClick={() => save.mutate()}
        >
          {save.isPending ? <Bi k="billpage.saving" layout="stacked" /> : <Bi k="billpage.save" layout="stacked" />}
        </button>
      </div>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

function PaymentsTab({
  bill,
  onRecord,
  onReverse,
}: {
  bill: BillDetail;
  onRecord: () => void;
  onReverse: (payment: Payment) => void;
}) {
  const due = bill.due;

  if (!due) {
    return (
      <p className="text-sm text-zinc-500">
        <Bi k="billpage.noCreditRecord" />
      </p>
    );
  }

  const canRecord =
    bill.status === "confirmed" &&
    (due.status === "open" || due.status === "partial");

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <DueStat label={biText("billpage.billNet")} value={due.original_amount} />
        <DueStat label={biText("billpage.paid")} value={due.paid_amount} />
        <DueStat label={biText("billpage.outstanding")} value={due.outstanding_amount} emphasis />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <DueDateEditor
          billId={bill.id}
          due={due}
          disabled={bill.status !== "confirmed"}
        />
        {canRecord && (
          <button type="button" className={btnPrimary} onClick={onRecord}>
            <Bi k="billpage.recordPayment" layout="stacked" />
          </button>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
              <th className="px-2 py-2 font-medium"><Bi k="billpage.payment" layout="stacked" /></th>
              <th className="px-2 py-2 font-medium"><Bi k="billpage.date" layout="stacked" /></th>
              <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.amount" layout="stacked" /></th>
              <th className="px-2 py-2 font-medium"><Bi k="billpage.reference" layout="stacked" /></th>
              <th className="px-2 py-2 font-medium"><Bi k="billpage.status" layout="stacked" /></th>
              <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.actions" layout="stacked" /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {bill.payments.length === 0 && (
              <tr>
                <td colSpan={6} className="px-2 py-6 text-zinc-500">
                  <Bi k="billpage.noPayments" />
                </td>
              </tr>
            )}
            {bill.payments.map((payment) => (
              <tr key={payment.id}>
                <td className="whitespace-nowrap px-2 py-2 font-mono text-xs">
                  {payment.payment_no}
                </td>
                <td className="whitespace-nowrap px-2 py-2">
                  {formatDate(payment.payment_date)}
                </td>
                <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                  {formatPKR(payment.amount)}
                </td>
                <td className="px-2 py-2 text-zinc-500">
                  {payment.reference || payment.note || "-"}
                  {payment.status === "reversed" && payment.reverse_reason ? (
                    <span className="ml-2 text-xs text-red-600">
                      {payment.reverse_reason}
                    </span>
                  ) : null}
                </td>
                <td className="px-2 py-2">
                  <Pill
                    tone={payment.status === "posted" ? "success" : "muted"}
                  >
                    {payment.status === "posted" ? <Bi k="status.posted" /> : <Bi k="status.reversed" />}
                  </Pill>
                </td>
                <td className="whitespace-nowrap px-2 py-2 text-right">
                  {payment.status === "posted" &&
                    bill.status === "confirmed" && (
                      <button
                        type="button"
                        className={btnDanger}
                        onClick={() => onReverse(payment)}
                      >
                        <Bi k="billpage.reverse" layout="stacked" />
                      </button>
                    )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ReversePaymentModal({
  payment,
  onClose,
}: {
  payment: Payment | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (payment) {
      setReason("");
      setError(null);
    }
  }, [payment]);

  const reverse = useMutation({
    mutationFn: () =>
      reversePayment(payment?.id as string, reason.trim()),
    onSuccess: () => {
      if (payment) {
        queryClient.invalidateQueries({ queryKey: ["bill", payment.bill_id] });
      }
      queryClient.invalidateQueries({ queryKey: ["bills"] });
      queryClient.invalidateQueries({ queryKey: ["dues"] });
      queryClient.invalidateQueries({ queryKey: ["cash-book"] });
      onClose();
    },
    onError: (err) => {
      setError(
        err instanceof ApiError ? err.message : biText("billpage.couldNotReversePayment")
      );
    },
  });

  return (
    <Modal
      open={Boolean(payment)}
      title={<span><Bi k="billpage.reversePayment" /> — {payment?.payment_no ?? ""}</span>}
      ariaLabel={`${biText("billpage.reversePayment")} — ${payment?.payment_no ?? ""}`}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className={btnSecondary}
            onClick={onClose}
            disabled={reverse.isPending}
          >
            <Bi k="action.cancel" layout="stacked" />
          </button>
          <button
            type="button"
            className={btnDanger}
            disabled={reverse.isPending || reason.trim().length < 3}
            onClick={() => reverse.mutate()}
          >
            {reverse.isPending ? <Bi k="billpage.reversing" layout="stacked" /> : <Bi k="billpage.reversePayment" layout="stacked" />}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-zinc-600 dark:text-zinc-300">
          <Bi k="billpage.reverseConfirm" />
        </p>
        {payment && (
          <div className="flex items-center justify-between rounded-md border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
            <span className="text-zinc-500"><Bi k="billpage.amount" /></span>
            <span className="font-semibold tabular-nums">
              {formatPKR(payment.amount)}
            </span>
          </div>
        )}
        <div>
          <label className={label} htmlFor="reverse-reason">
            <Bi k="billpage.reverseReasonMin3" />
          </label>
          <textarea
            id="reverse-reason"
            className={input}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={reverse.isPending}
          />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Modal>
  );
}

function InayatRow({
  billId,
  item,
  editable,
  onChanged,
}: {
  billId: string;
  item: BillItem;
  editable: boolean;
  onChanged: (result: BillWriteResult) => void;
}) {
  const [method, setMethod] = useState<InayatMethod>(
    item.inayat_sale_method ?? "per_unit"
  );
  const [value, setValue] = useState(item.inayat_sale_value ?? "0");
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () =>
      updateItem(billId, item.id, {
        inayat_sale_method: method,
        inayat_sale_value: value,
      }),
    onSuccess: (result) => {
      setError(null);
      onChanged(result);
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : biText("billpage.couldNotSaveInayat"));
    },
  });

  const invalid =
    value.trim() === "" ||
    Number.isNaN(Number(value)) ||
    Number(value) < 0 ||
    (method === "percent" && Number(value) > 100);

  useEffect(() => {
    setMethod(item.inayat_sale_method ?? "per_unit");
    setValue(item.inayat_sale_value ?? "0");
  }, [item.inayat_sale_method, item.inayat_sale_value]);

  return (
    <tr>
      <td className="px-2 py-2 font-medium">{item.item_name}</td>
      <td className="px-2 py-2 text-right tabular-nums">{item.quantity}</td>
      <td className="px-2 py-2 text-right tabular-nums">
        {formatPKR(item.actual_sales_rate)}
      </td>
      <td className="px-2 py-2">
        <select
          className={input}
          value={method}
          disabled={!editable || save.isPending}
          onChange={(event) => {
            setMethod(event.target.value as InayatMethod);
          }}
          onBlur={() => {
            if (!invalid) save.mutate();
          }}
        >
          <option value="per_unit">{biText("billpage.perUnit")}</option>
          <option value="percent">%</option>
          <option value="fixed_total">{biText("billpage.fixedTotal")}</option>
        </select>
      </td>
      <td className="px-2 py-2">
        <input
          className={cn(input, "text-right", invalid && "border-red-500")}
          inputMode="decimal"
          value={value}
          disabled={!editable || save.isPending}
          onChange={(event) => setValue(event.target.value)}
          onBlur={() => {
            if (!invalid) save.mutate();
          }}
        />
        {error && <div className="mt-1 text-xs text-red-600">{error}</div>}
      </td>
      <td className="px-2 py-2 text-right tabular-nums">
        {formatPKR(item.inayat_sale_amount)}
      </td>
      <td className="px-2 py-2 text-right tabular-nums">
        {formatPKR(item.rate_with_inayat)}
      </td>
      <td className="px-2 py-2 text-right tabular-nums">
        {formatPKR(item.displayed_sales_amount)}
      </td>
      <td className="px-2 py-2 text-zinc-500">-</td>
    </tr>
  );
}

function InayatSection({
  bill,
  onChanged,
}: {
  bill: BillDetail;
  onChanged: (result: BillWriteResult) => void;
}) {
  const [applyMethod, setApplyMethod] = useState<InayatMethod>("per_unit");
  const [applyValue, setApplyValue] = useState("0");
  const [error, setError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const editable = bill.status === "draft";

  const toggle = useMutation({
    mutationFn: (enabled: boolean) =>
      updateInayat(bill.id, {
        enabled,
        method: enabled ? applyMethod : undefined,
        value: enabled ? applyValue : undefined,
      }),
    onSuccess: (result) => {
      setError(null);
      queryClient.setQueryData<BillDetail>(["bill", bill.id], (old) =>
        old
          ? {
              ...old,
              ...result.bill,
              items: result.items ?? old.items,
              deductions: result.deductions,
              inayat_sale_enabled: result.bill.inayat_sale_enabled,
            }
          : old
      );
      queryClient.invalidateQueries({ queryKey: ["bills"] });
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : biText("billpage.couldNotUpdateInayat"));
    },
  });

  const applyAll = useMutation({
    mutationFn: () =>
      applyInayatToAll(bill.id, {
        method: applyMethod,
        value: applyValue,
      }),
    onSuccess: (result) => {
      setError(null);
      queryClient.setQueryData<BillDetail>(["bill", bill.id], (old) =>
        old
          ? {
              ...old,
              ...result.bill,
              items: result.items ?? old.items,
              deductions: result.deductions,
              inayat_sale_enabled: true,
            }
          : old
      );
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : biText("billpage.couldNotApplyInayat"));
    },
  });

  const invalidApply =
    applyValue.trim() === "" ||
    Number.isNaN(Number(applyValue)) ||
    Number(applyValue) < 0 ||
    (applyMethod === "percent" && Number(applyValue) > 100);

  return (
    <section className={card}>
      <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <h2 className="text-sm font-semibold"><Bi k="field.inayatSale" /></h2>
        <label className="flex items-center gap-2 text-xs text-zinc-500">
          <Bi k="billpage.enableInayat" />
          <input
            type="checkbox"
            checked={bill.inayat_sale_enabled}
            disabled={!editable || toggle.isPending}
            onChange={(event) => toggle.mutate(event.target.checked)}
          />
        </label>
      </div>

      {bill.inayat_sale_enabled ? (
        <div className="overflow-x-auto">
          {editable && (
            <div className="flex flex-wrap items-end gap-2 border-b border-zinc-200 p-3 dark:border-zinc-800">
              <div>
                <div className={label}><Bi k="billpage.applyToAll" /></div>
                <select
                  className={input}
                  value={applyMethod}
                  onChange={(event) =>
                    setApplyMethod(event.target.value as InayatMethod)
                  }
                >
                  <option value="per_unit">{biText("billpage.perUnit")}</option>
                  <option value="percent">%</option>
                  <option value="fixed_total">{biText("billpage.fixedTotal")}</option>
                </select>
              </div>
              <div>
                <div className={label}><Bi k="billpage.value" /></div>
                <input
                  className={cn(input, "text-right", invalidApply && "border-red-500")}
                  inputMode="decimal"
                  value={applyValue}
                  onChange={(event) => setApplyValue(event.target.value)}
                />
              </div>
              <button
                type="button"
                className={btnSecondary}
                disabled={invalidApply || applyAll.isPending}
                onClick={() => applyAll.mutate()}
              >
                <Bi k="billpage.applyToAllItems" layout="stacked" />
              </button>
            </div>
          )}
          {error && <p className="px-3 pt-2 text-xs text-red-600">{error}</p>}
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                <th className="px-2 py-2 font-medium"><Bi k="billpage.itemName" layout="stacked" /></th>
                <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.qty" layout="stacked" /></th>
                <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.rate2Actual" layout="stacked" /></th>
                <th className="px-2 py-2 font-medium"><Bi k="billpage.method" layout="stacked" /></th>
                <th className="w-32 px-2 py-2 text-right font-medium"><Bi k="billpage.value" layout="stacked" /></th>
                <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.inayatTotal" layout="stacked" /></th>
                <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.rate1" layout="stacked" /></th>
                <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.displayedAmount" layout="stacked" /></th>
                <th className="px-2 py-2 font-medium"><Bi k="billpage.note" layout="stacked" /></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {bill.items.map((item) => (
                <InayatRow
                  key={`${item.id}:${item.updated_at}`}
                  billId={bill.id}
                  item={item}
                  editable={editable}
                  onChanged={onChanged}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="px-4 py-5 text-sm text-zinc-500">
          <Bi k="billpage.enableInayatHint" />
        </div>
      )}
    </section>
  );
}

function BillDocumentActions({ bill }: { bill: BillDetail }) {
  const [busy, setBusy] = useState<"print" | "share" | "download" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function preparePdf() {
    const pdf = await import("@/lib/bill-pdf");
    const blob = pdf.billPdfBlob(bill);
    return {
      blob,
      fileName: pdf.billPdfFileName(bill),
      message: pdf.billWhatsAppMessage(bill),
      whatsappUrl: pdf.whatsappShareUrl(bill),
    };
  }

  function saveBlob(blob: Blob, fileName: string) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function printBill() {
    setBusy("print");
    setError(null);
    setNotice(null);
    try {
      const { blob } = await preparePdf();
      const url = URL.createObjectURL(blob);
      const viewer = window.open(url, "_blank");
      if (!viewer) {
        window.print();
      } else {
        viewer.focus();
      }
      setNotice(biText("bill.printHint"));
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      setError(err instanceof Error ? err.message : biText("bill.pdfError"));
    } finally {
      setBusy(null);
    }
  }

  async function downloadPdf() {
    setBusy("download");
    setError(null);
    setNotice(null);
    try {
      const { blob, fileName } = await preparePdf();
      saveBlob(blob, fileName);
    } catch (err) {
      setError(err instanceof Error ? err.message : biText("bill.pdfError"));
    } finally {
      setBusy(null);
    }
  }

  async function shareOnWhatsApp() {
    setBusy("share");
    setError(null);
    setNotice(null);
    try {
      const { blob, fileName, message, whatsappUrl } = await preparePdf();
      const file = new File([blob], fileName, { type: "application/pdf" });
      const shareNavigator = navigator as Navigator & {
        canShare?: (data: { files: File[] }) => boolean;
        share?: (data: { files: File[]; title: string; text: string }) => Promise<void>;
      };

      if (
        typeof shareNavigator.canShare === "function" &&
        typeof shareNavigator.share === "function" &&
        shareNavigator.canShare({ files: [file] })
      ) {
        try {
          await shareNavigator.share({
            files: [file],
            title: `Bill ${bill.bill_no}`,
            text: message,
          });
          return;
        } catch (err) {
          if (err instanceof Error && err.name === "AbortError") return;
          throw err;
        }
      }

      saveBlob(blob, fileName);
      const opened = window.open(whatsappUrl, "_blank", "noopener,noreferrer");
      if (!opened) window.location.href = whatsappUrl;
      setNotice(biText("bill.shareManual"));
    } catch (err) {
      setError(err instanceof Error ? err.message : biText("bill.pdfError"));
    } finally {
      setBusy(null);
    }
  }

  const whatsappButton =
    "inline-flex items-center justify-center gap-2 rounded-md bg-[#25D366] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#1ebe5d] disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <section className={`${card} p-4 print:hidden`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-xs uppercase tracking-wide text-zinc-500">PDF</div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={btnSecondary}
            disabled={busy !== null}
            onClick={printBill}
          >
            {busy === "print" ? (
              <Bi k="bill.pdfPreparing" layout="stacked" />
            ) : (
              <Bi k="bill.print" layout="stacked" />
            )}
          </button>
          <button
            type="button"
            className={whatsappButton}
            disabled={busy !== null}
            onClick={shareOnWhatsApp}
          >
            {busy === "share" ? (
              <Bi k="bill.pdfPreparing" layout="stacked" />
            ) : (
              <Bi k="bill.shareWhatsapp" layout="stacked" />
            )}
          </button>
          <button
            type="button"
            className={btnSecondary}
            disabled={busy !== null}
            onClick={downloadPdf}
          >
            {busy === "download" ? (
              <Bi k="bill.pdfPreparing" layout="stacked" />
            ) : (
              <Bi k="bill.downloadPdf" layout="stacked" />
            )}
          </button>
        </div>
      </div>
      {notice && <p className="mt-3 text-xs text-zinc-500">{notice}</p>}
      {error && <p className="mt-3 text-xs text-red-600">{error}</p>}
    </section>
  );
}

export function BillDetailView({ billId }: { billId: string }) {
  const id = billId;
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<"accounting" | "payments" | "history">(
    "accounting"
  );
  const [directionError, setDirectionError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [purchaserError, setPurchaserError] = useState<string | null>(null);
  const [ledgerMessage, setLedgerMessage] = useState<string | null>(null);

  const [recordOpen, setRecordOpen] = useState(false);
  const [reverseTarget, setReverseTarget] = useState<Payment | null>(null);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [preview, setPreview] = useState<PostingPreview | null>(null);
  const [purchaserPreviewRows, setPurchaserPreviewRows] = useState<
    BillPurchaserSummaryRow[]
  >([]);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [voidError, setVoidError] = useState<string | null>(null);

  const { data: bill, isPending, isError } = useQuery({
    queryKey: ["bill", id],
    queryFn: () => getBill(id as string),
    enabled: Boolean(id),
  });

  const editable = bill?.status === "draft";

  const { data: deductionTypes } = useQuery({
    queryKey: ["deduction-types", bill?.direction],
    queryFn: () => listDeductionTypes({ direction: bill?.direction, active: true }),
    enabled: Boolean(editable && bill?.direction),
  });

  const recalc = useMutation({
    mutationFn: () => recalculate(id as string),
    onSuccess: (updated) => {
      queryClient.setQueryData<BillDetail>(["bill", id], (old) =>
        old ? { ...old, ...updated } : old
      );
      queryClient.invalidateQueries({ queryKey: ["bills"] });
    },
  });

  const changeDirection = useMutation({
    mutationFn: (direction: BillDirection) =>
      updateBill(id as string, { direction }),
    onSuccess: (updated) => {
      setDirectionError(null);
      queryClient.setQueryData<BillDetail>(["bill", id], (old) =>
        old ? { ...old, ...updated } : old
      );
      queryClient.invalidateQueries({ queryKey: ["bills"] });
    },
    onError: (err) => {
      setDirectionError(
        err instanceof ApiError ? err.message : biText("billpage.couldNotChangeDirection")
      );
    },
  });

  const changePurchaser = useMutation({
    mutationFn: (purchaser: Purchaser | null) =>
      updateBill(id as string, { purchaser_id: purchaser?.id ?? null }),
    onSuccess: (updated) => {
      setPurchaserError(null);
      queryClient.setQueryData<BillDetail>(["bill", id], (old) =>
        old ? { ...old, ...updated } : old
      );
      queryClient.invalidateQueries({ queryKey: ["bills"] });
    },
    onError: (err) => {
      setPurchaserError(
        err instanceof ApiError ? err.message : biText("billpage.couldNotChangePurchaser")
      );
    },
  });

  const confirm = useMutation({
    mutationFn: () => confirmBill(id as string),
    onSuccess: (result) => {
      setConfirmOpen(false);
      setActionError(null);
      setLedgerMessage(
        result.purchaser_entries?.length
          ? biText("billpage.postedToPurchasers").replace("{count}", String(result.purchaser_entries.length))
          : result.purchaser_entry
            ? biText("billpage.addedToLedger")
                .replace("{name}", result.bill.purchaser_name ?? bill?.purchaser_name ?? biText("billpage.purchaser"))
                .replace("{amount}", formatPKR(result.purchaser_entry.debit))
            : null
      );
      queryClient.invalidateQueries({ queryKey: ["bill", id] });
      queryClient.invalidateQueries({ queryKey: ["bills"] });
      setTab("accounting");
    },
    onError: (err) => {
      setActionError(err instanceof ApiError ? err.message : biText("billpage.confirmFailed"));
    },
  });

  const voidMutation = useMutation({
    mutationFn: () => voidBill(id as string, voidReason.trim()),
    onSuccess: (result) => {
      setVoidOpen(false);
      setVoidReason("");
      setVoidError(null);
      setLedgerMessage(
        result.purchaser_reversal
          ? biText("billpage.reversalPostedToLedger").replace("{name}", result.bill.purchaser_name ?? bill?.purchaser_name ?? biText("billpage.purchaser"))
          : null
      );
      queryClient.invalidateQueries({ queryKey: ["bill", id] });
      queryClient.invalidateQueries({ queryKey: ["bills"] });
    },
    onError: (err) => {
      setVoidError(err instanceof ApiError ? err.message : biText("billpage.voidFailed"));
    },
  });

  async function openConfirm() {
    setActionError(null);
    setPreview(null);
    setPurchaserPreviewRows([]);
    setConfirmOpen(true);
    setPreviewLoading(true);
    try {
      const updated = await recalculate(id as string);
      queryClient.setQueryData<BillDetail>(["bill", id], (old) =>
        old ? { ...old, ...updated } : old
      );
      const [postingResult, purchaserResult] = await Promise.all([
        getPostingPreview(id as string),
        bill?.vehicle_id
          ? getPurchaserSummary(id as string)
          : Promise.resolve(null),
      ]);
      setPreview(postingResult);
      setPurchaserPreviewRows(purchaserResult?.rows ?? []);
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : biText("billpage.couldNotLoadPostingPreview")
      );
    } finally {
      setPreviewLoading(false);
    }
  }

  if (!id) {
    return <div className="text-sm text-red-600"><Bi k="billpage.invalidId" /></div>;
  }

  if (isPending) {
    return <div className="text-sm text-zinc-500"><Bi k="billpage.loadingBill" /></div>;
  }

  if (isError || !bill) {
    return <div className="text-sm text-red-600"><Bi k="billpage.loadError" /></div>;
  }

  const onItemChanged = (result: BillWriteResult, removedId?: string) =>
    applyWriteResult(queryClient, bill.id, result, removedId);

  return (
    <div className="space-y-4">
      {ledgerMessage && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
          {ledgerMessage}
        </div>
      )}
      <section className={card}>
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-mono text-xl font-semibold">{bill.bill_no}</h1>
              <StatusBadge status={bill.status} />
              {bill.due && bill.status === "confirmed" && (
                <Pill tone={DUE_STATUS_META[bill.due.status].tone}>
                  <Bi k={DUE_STATUS_META[bill.due.status].labelKey} />
                </Pill>
              )}
              <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                {shortDirection(bill.direction)}
              </span>
            </div>
            <div className="mt-2 text-sm">
              <span className="font-medium">{bill.trader.name}</span>
              {bill.trader.marka && (
                <span className="ml-2 text-zinc-600 dark:text-zinc-300">
                  ({bill.trader.marka})
                </span>
              )}
              <span className="ml-2 text-zinc-500">
                {bill.trader.trader_code}
                {bill.trader.phone ? ` · ${bill.trader.phone}` : ""}
              </span>
            </div>
            {bill.vehicle_id ? (
              <div className="mt-4 grid max-w-xl gap-2 text-sm sm:grid-cols-3">
                <div>
                  <div className="text-xs font-medium text-zinc-500">
                    <Bi k="billpage.vehicleNumberLabel" />
                  </div>
                  <div>{bill.vehicle?.vehicle_number ?? "—"}</div>
                </div>
                <div>
                  <div className="text-xs font-medium text-zinc-500"><Bi k="billpage.marka" /></div>
                  <div>{bill.vehicle?.marka || "—"}</div>
                </div>
                <div>
                  <div className="text-xs font-medium text-zinc-500">
                    <Bi k="billpage.arrivalDate" />
                  </div>
                  <div>
                    {bill.vehicle?.arrival_date
                      ? formatDate(bill.vehicle.arrival_date)
                      : "—"}
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-4 max-w-xl">
                {editable ? (
                  <>
                    <PurchaserCombobox
                      value={
                        bill.purchaser_id
                          ? {
                              id: bill.purchaser_id,
                              code: bill.purchaser_code ?? "",
                              name: bill.purchaser_name ?? biText("billpage.purchaser"),
                            }
                          : null
                      }
                      onChange={(purchaser) =>
                        changePurchaser.mutate(purchaser)
                      }
                      disabled={changePurchaser.isPending}
                    />
                    {purchaserError && (
                      <p className="mt-1 text-xs text-red-600">
                        {purchaserError}
                      </p>
                    )}
                  </>
                ) : (
                  <div>
                    <div className="text-xs font-medium text-zinc-500">
                      <Bi k="billpage.purchaser" />
                    </div>
                    {bill.purchaser_id ? (
                      <Link
                        className="text-sm font-medium text-emerald-700 underline dark:text-emerald-400"
                        href={`/ledgers/purchasers/${bill.purchaser_id}`}
                      >
                        {bill.purchaser_code} · {bill.purchaser_name}
                      </Link>
                    ) : (
                      <div className="text-sm text-zinc-500">—</div>
                    )}
                  </div>
                )}
              </div>
            )}
            {bill.notes && (
              <p className="mt-1 text-sm text-zinc-500">{bill.notes}</p>
            )}

            {editable && (
              <div className="mt-3">
                <div className={label}><Bi k="billpage.direction" /></div>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      "payable_to_trader",
                      "receivable_from_trader",
                    ] as BillDirection[]
                  ).map((direction) => (
                    <button
                      key={direction}
                      type="button"
                      className={cn(
                        "rounded-md border px-3 py-1.5 text-sm font-medium transition",
                        bill.direction === direction
                          ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                          : "border-zinc-300 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                      )}
                      disabled={changeDirection.isPending}
                      onClick={() => {
                        if (bill.direction !== direction) {
                          changeDirection.mutate(direction);
                        }
                      }}
                    >
                      {directionLabel(direction)}
                    </button>
                  ))}
                </div>
                {directionError && (
                  <p className="mt-1 text-xs text-red-600">{directionError}</p>
                )}
              </div>
            )}
          </div>
          <div className="text-sm sm:text-right">
            <div className="text-xs uppercase tracking-wide text-zinc-500">
              <Bi k="billpage.billDateLabel" />
            </div>
            <div className="font-medium">{formatDate(bill.bill_date)}</div>
            {!editable && bill.status === "confirmed" && (
              <div className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">
                <Bi k="billpage.confirmedAtLabel" /> {bill.confirmed_at ? formatDate(bill.confirmed_at) : ""}
              </div>
            )}
            {bill.status === "void" && (
              <div className="mt-2 max-w-xs text-xs text-red-700 dark:text-red-400">
                <Bi k="billpage.voidedAtLabel" /> {bill.voided_at ? formatDate(bill.voided_at) : ""}
                {bill.void_reason ? ` · ${bill.void_reason}` : ""}
              </div>
            )}
            {bill.status === "cancelled" && (
              <div className="mt-2 text-xs text-zinc-500"><Bi k="billpage.billCancelled" /></div>
            )}
          </div>
        </div>
      </section>

      {bill.status === "confirmed" && <BillDocumentActions bill={bill} />}

      <LaagaSection
        key={`${bill.laaga_enabled}:${bill.laaga_rate}:${bill.laaga_unit}`}
        bill={bill}
        editable={editable}
      />

      {bill.vehicle_id ? (
        <VehicleBillSalesSection
          bill={bill}
          editable={Boolean(editable)}
          onChanged={onItemChanged}
        />
      ) : (
      <section className={card}>
        <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <h2 className="text-sm font-semibold"><Bi k="billpage.billItems" /></h2>
          <span className="text-xs text-zinc-500">
            {biText("billpage.itemCount").replace("{count}", String(bill.items.length))}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                <th className="px-2 py-2 font-medium"><Bi k="billpage.itemName" layout="stacked" /></th>
                <th className="w-28 px-2 py-2 text-right font-medium"><Bi k="billpage.quantity" layout="stacked" /></th>
                <th className="w-24 px-2 py-2 font-medium"><Bi k="billpage.unit" layout="stacked" /></th>
                <th className="w-32 px-2 py-2 text-right font-medium"><Bi k="billpage.rate" layout="stacked" /></th>
                <th className="w-36 px-2 py-2 text-right font-medium"><Bi k="billpage.amount" layout="stacked" /></th>
                <th className="w-24 px-2 py-2 text-right font-medium"><Bi k="billpage.actions" layout="stacked" /></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {bill.items.length === 0 && !editable && (
                <tr>
                  <td colSpan={6} className="px-2 py-6 text-zinc-500">
                    <Bi k="billpage.noItemsOnBill" />
                  </td>
                </tr>
              )}
              {bill.items.map((item) => (
                <ItemRow
                  key={`${item.id}:${item.updated_at}`}
                  billId={bill.id}
                  item={item}
                  editable={editable}
                  onChanged={onItemChanged}
                />
              ))}
              {editable && (
                <NewItemRow
                  billId={bill.id}
                  onAdded={(result) => applyWriteResult(queryClient, bill.id, result)}
                />
              )}
            </tbody>
          </table>
        </div>
      </section>
      )}

      <section className={card}>
        <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <h2 className="text-sm font-semibold"><Bi k="billpage.deductions" /></h2>
          <span className="text-xs text-zinc-500">
            {biText("billpage.deductionCount").replace("{count}", String(bill.deductions.length))}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                <th className="px-2 py-2 font-medium"><Bi k="billpage.deductionType" layout="stacked" /></th>
                <th className="w-28 px-2 py-2 font-medium"><Bi k="billpage.method" layout="stacked" /></th>
                <th className="w-32 px-2 py-2 text-right font-medium"><Bi k="billpage.value" layout="stacked" /></th>
                <th className="w-36 px-2 py-2 text-right font-medium"><Bi k="billpage.amount" layout="stacked" /></th>
                <th className="px-2 py-2 font-medium"><Bi k="billpage.note" layout="stacked" /></th>
                <th className="w-24 px-2 py-2 text-right font-medium"><Bi k="billpage.actions" layout="stacked" /></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {bill.deductions.length === 0 && !editable && (
                <tr>
                  <td colSpan={6} className="px-2 py-6 text-zinc-500">
                    <Bi k="billpage.noDeductionsOnBill" />
                  </td>
                </tr>
              )}
              {bill.deductions.map((deduction) => (
                <DeductionRow
                  key={`${deduction.id}:${deduction.updated_at}`}
                  billId={bill.id}
                  deduction={deduction}
                  editable={editable}
                  onChanged={(result) =>
                    applyWriteResult(queryClient, bill.id, result)
                  }
                />
              ))}
              {editable && (
                <NewDeductionRow
                  billId={bill.id}
                  types={deductionTypes ?? []}
                  onAdded={(result) =>
                    applyWriteResult(queryClient, bill.id, result)
                  }
                />
              )}
            </tbody>
          </table>
        </div>
      </section>

      {!confirmOpen && (
        <InayatSection
          bill={bill}
          onChanged={(result) => applyWriteResult(queryClient, bill.id, result)}
        />
      )}

      {editable ? (
        <div className="sticky bottom-0 z-10 -mx-4 border-t border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 flex-1">
              <BillSummary bill={bill} showInayatBreakdown={!confirmOpen} />
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                className={btnSecondary}
                disabled={recalc.isPending}
                onClick={() => recalc.mutate()}
              >
                {recalc.isPending ? <Bi k="billpage.recalculating" layout="stacked" /> : <Bi k="billpage.recalculate" layout="stacked" />}
              </button>
              <button type="button" className={btnPrimary} onClick={openConfirm}>
                <Bi k="billpage.saveAndConfirm" layout="stacked" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <section className={`${card} p-5`}>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex-1">
                <BillSummary bill={bill} showInayatBreakdown={false} />
              </div>
              {bill.status === "confirmed" && (
                <button
                  type="button"
                  className={btnDanger}
                  onClick={() => {
                    setVoidError(null);
                    setVoidOpen(true);
                  }}
                >
                  <Bi k="billpage.voidBill" layout="stacked" />
                </button>
              )}
            </div>
          </section>

          <section className={card}>
            <div className="flex items-center gap-1 border-b border-zinc-200 px-4 pt-3 dark:border-zinc-800">
              <button
                type="button"
                className={cn(
                  "px-3 py-2 text-sm font-medium",
                  tab === "accounting"
                    ? "border-b-2 border-emerald-500 text-zinc-900 dark:text-white"
                    : "text-zinc-500"
                )}
                onClick={() => setTab("accounting")}
              >
                <Bi k="billpage.tabAccounting" layout="stacked" />
              </button>
              <button
                type="button"
                className={cn(
                  "px-3 py-2 text-sm font-medium",
                  tab === "payments"
                    ? "border-b-2 border-emerald-500 text-zinc-900 dark:text-white"
                    : "text-zinc-500"
                )}
                onClick={() => setTab("payments")}
              >
                <Bi k="billpage.tabPayments" layout="stacked" />
              </button>
              <button
                type="button"
                className={cn(
                  "px-3 py-2 text-sm font-medium",
                  tab === "history"
                    ? "border-b-2 border-emerald-500 text-zinc-900 dark:text-white"
                    : "text-zinc-500"
                )}
                onClick={() => setTab("history")}
              >
                <Bi k="billpage.tabHistory" layout="stacked" />
              </button>
            </div>
            <div className="p-4">
              {tab === "accounting" ? (
                <AccountingTab bill={bill} />
              ) : tab === "payments" ? (
                <PaymentsTab
                  bill={bill}
                  onRecord={() => setRecordOpen(true)}
                  onReverse={(payment) => setReverseTarget(payment)}
                />
              ) : (
                <HistoryTab billId={bill.id} />
              )}
            </div>
          </section>
        </>
      )}

      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4">
          <div className={`${card} mt-10 w-full max-w-2xl`}>
            <div className="border-b border-zinc-200 px-5 py-3 dark:border-zinc-800">
              <h2 className="text-base font-semibold"><Bi k="billpage.confirmBill" /></h2>
            </div>
            <div className="max-h-[70vh] space-y-4 overflow-y-auto p-5">
              <BillSummary bill={bill} />

              {bill.vehicle_id && (
                <div>
                  <div className={label}><Bi k="billpage.purchaserWisePosting" /></div>
                  {purchaserPreviewRows.length > 0 ? (
                    <div className="overflow-x-auto rounded border border-zinc-200 dark:border-zinc-800">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                            <th className="px-2 py-2 font-medium"><Bi k="billpage.purchaser" layout="stacked" /></th>
                            <th className="px-2 py-2 font-medium"><Bi k="billpage.purchaserType" layout="stacked" /></th>
                            <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.nags" layout="stacked" /></th>
                            <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.displayedAmount" layout="stacked" /></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                          {purchaserPreviewRows.map((row) => (
                            <tr
                              key={`${row.payment_type}:${row.purchaser_id ?? "naqad"}`}
                            >
                              <td className="px-2 py-2">
                                {row.purchaser_id
                                  ? `${row.purchaser_code ?? ""} · ${row.purchaser_name}`
                                  : biText("field.naqad")}
                              </td>
                              <td className="px-2 py-2">
                                {row.payment_type === "cash" ? <Bi k="billpage.cash" /> : <Bi k="billpage.credit" />}
                              </td>
                              <td className="px-2 py-2 text-right tabular-nums">
                                {row.nags}
                              </td>
                              <td className="px-2 py-2 text-right tabular-nums">
                                {formatPKR(row.displayed_amount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-sm text-zinc-500">
                      <Bi k="billpage.noPurchaserLines" />
                    </p>
                  )}
                </div>
              )}

              <div>
                <div className={label}><Bi k="billpage.postingPreview" /></div>
                {previewLoading && (
                  <p className="text-sm text-zinc-500"><Bi k="billpage.loadingPreview" /></p>
                )}
                {!previewLoading && preview && (
                  <div className="overflow-x-auto rounded border border-zinc-200 dark:border-zinc-800">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                          <th className="px-2 py-2 font-medium"><Bi k="billpage.account" layout="stacked" /></th>
                          <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.debit" layout="stacked" /></th>
                          <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.credit" layout="stacked" /></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {confirmationPreviewLines(preview.lines).map((line, index) => (
                          <tr key={`${line.account_id}-${index}`}>
                            <td className="px-2 py-2">
                              {line.account_code && (
                                <span className="font-mono text-xs text-zinc-500">
                                  {line.account_code}
                                </span>
                              )}{" "}
                              {line.account_name}
                            </td>
                            <td className="px-2 py-2 text-right tabular-nums">
                              {formatPKR(line.debit)}
                            </td>
                            <td className="px-2 py-2 text-right tabular-nums">
                              {formatPKR(line.credit)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {!previewLoading && !preview && !actionError && (
                  <p className="text-sm text-zinc-500"><Bi k="billpage.noPreview" /></p>
                )}
              </div>

              <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
                <Bi k="billpage.confirmCannotEdit" />
              </p>

              {actionError && (
                <p className="text-sm text-red-600">{actionError}</p>
              )}
            </div>
            <div className="flex justify-end gap-2 border-t border-zinc-200 px-5 py-3 dark:border-zinc-800">
              <button
                type="button"
                className={btnSecondary}
                onClick={() => setConfirmOpen(false)}
                disabled={confirm.isPending}
              >
                <Bi k="action.cancel" layout="stacked" />
              </button>
              <button
                type="button"
                className={btnPrimary}
                disabled={confirm.isPending || previewLoading || !preview}
                onClick={() => confirm.mutate()}
              >
                {confirm.isPending ? <Bi k="billpage.confirming" layout="stacked" /> : <Bi k="billpage.confirmBill" layout="stacked" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {voidOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4">
          <div className={`${card} mt-10 w-full max-w-lg`}>
            <div className="border-b border-zinc-200 px-5 py-3 dark:border-zinc-800">
              <h2 className="text-base font-semibold"><Bi k="billpage.voidBill" /></h2>
            </div>
            <div className="space-y-3 p-5">
              <p className="text-sm text-zinc-600 dark:text-zinc-300">
                <Bi k="billpage.voidCannotUndo" />
              </p>
              <div>
                <label className={label} htmlFor="void-reason">
                  <Bi k="billpage.reasonMin5" />
                </label>
                <textarea
                  id="void-reason"
                  className={input}
                  rows={3}
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                />
              </div>
              {voidError && <p className="text-sm text-red-600">{voidError}</p>}
            </div>
            <div className="flex justify-end gap-2 border-t border-zinc-200 px-5 py-3 dark:border-zinc-800">
              <button
                type="button"
                className={btnSecondary}
                onClick={() => setVoidOpen(false)}
                disabled={voidMutation.isPending}
              >
                <Bi k="action.cancel" layout="stacked" />
              </button>
              <button
                type="button"
                className={btnDanger}
                disabled={
                  voidMutation.isPending || voidReason.trim().length < 5
                }
                onClick={() => voidMutation.mutate()}
              >
                {voidMutation.isPending ? <Bi k="billpage.voiding" layout="stacked" /> : <Bi k="billpage.voidBill" layout="stacked" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {bill.due && (
        <RecordPaymentModal
          open={recordOpen}
          billId={bill.id}
          billNo={bill.bill_no}
          outstanding={bill.due.outstanding_amount}
          onClose={() => setRecordOpen(false)}
        />
      )}

      <ReversePaymentModal
        payment={reverseTarget}
        onClose={() => setReverseTarget(null)}
      />
    </div>
  );
}
