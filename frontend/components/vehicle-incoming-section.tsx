"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addIncomingItem,
  applyIncomingWriteResult,
  deleteIncomingItem,
  updateIncomingItem,
  type UpdateIncomingItemInput,
} from "@/lib/api/bills";
import {
  listStockProducts,
  listStockUnits,
  type StockProduct,
  type StockUnit,
} from "@/lib/api/stock";
import type { Purchaser } from "@/lib/api/purchasers";
import type {
  BillDetail,
  BillIncomingWriteResult,
  BillPaymentType,
  InayatMethod,
  VehicleIncomingItem,
} from "@/lib/api/types";
import { ApiError } from "@/lib/api/client";
import { formatDate, formatPKR } from "@/lib/format";
import { Bi, biText } from "@/lib/i18n/bi";
import { PurchaserCombobox } from "./purchaser-combobox";
import { btnDanger, btnPrimary, btnSecondary, card, input, label } from "./ui";

const CUSTOM_PRODUCT = "__custom__";

type IncomingGroup = {
  key: string;
  paymentType: BillPaymentType;
  purchaserId: string | null;
  items: VehicleIncomingItem[];
};

type IncomingDraft = {
  key: number;
  productId: string;
  customCode: string;
  customName: string;
  customUnit: string;
  quantity: string;
  rate: string;
};

function formatQuantity(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return value.toFixed(3).replace(/\.?0+$/, "") || "0";
}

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

function emptyRow(defaultUnit: string, key: number): IncomingDraft {
  return {
    key,
    productId: "",
    customCode: "",
    customName: "",
    customUnit: defaultUnit,
    quantity: "",
    rate: "",
  };
}

function groupIncoming(items: VehicleIncomingItem[]): IncomingGroup[] {
  const grouped = new Map<string, IncomingGroup>();
  for (const item of items) {
    const paymentType = item.payment_type === "credit" ? "credit" : "cash";
    const purchaserId = paymentType === "credit" ? item.purchaser_id : null;
    const key =
      paymentType === "cash"
        ? "cash"
        : `credit:${purchaserId ?? `missing:${item.id}`}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.items.push(item);
    } else {
      grouped.set(key, { key, paymentType, purchaserId, items: [item] });
    }
  }
  return [...grouped.values()];
}

function IncomingRow({
  billId,
  item,
  editable,
  onChanged,
}: {
  billId: string;
  item: VehicleIncomingItem;
  editable: boolean;
  onChanged: (result: BillIncomingWriteResult) => void;
}) {
  const [quantity, setQuantity] = useState(item.quantity);
  const [rate, setRate] = useState(item.rate ?? "");
  const [method, setMethod] = useState<InayatMethod | "">(
    item.inayat_sale_method ?? ""
  );
  const [inayatValue, setInayatValue] = useState(item.inayat_sale_value ?? "0");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const dirty =
    !sameDecimal(quantity, item.quantity) ||
    !sameDecimal(rate, item.rate ?? "") ||
    method !== (item.inayat_sale_method ?? "") ||
    !sameDecimal(inayatValue, item.inayat_sale_value ?? "0");

  async function save() {
    if (!editable || !dirty || saving) return;
    const fields: UpdateIncomingItemInput = {};
    if (!sameDecimal(quantity, item.quantity)) fields.quantity = quantity.trim();
    if (!sameDecimal(rate, item.rate ?? "")) fields.rate = rate.trim() || "0";
    if (method !== (item.inayat_sale_method ?? "")) {
      fields.inayat_sale_method = method || null;
    }
    if (!sameDecimal(inayatValue, item.inayat_sale_value ?? "0")) {
      fields.inayat_sale_value = inayatValue.trim() || "0";
    }
    if (Object.keys(fields).length === 0) return;
    setSaving(true);
    setError(null);
    try {
      onChanged(await updateIncomingItem(billId, item.id, fields));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : biText("billpage.saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (
      !window.confirm(
        biText("billpage.confirmDelete").replace("{name}", item.item_name)
      )
    ) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      onChanged(await deleteIncomingItem(billId, item.id));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : biText("billpage.deleteFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <tr className={saving ? "opacity-60" : undefined}>
        <td className="min-w-48 px-2 py-2">
          <div className="font-medium">{item.item_name}</div>
          {!item.product_id && (
            <div className="text-xs text-zinc-500">(not in stock)</div>
          )}
        </td>
        <td className="w-20 px-2 py-2 text-zinc-500">{item.unit || "—"}</td>
        <td className="w-24 px-2 py-2">
          {editable ? (
            <input
              aria-label={biText("billpage.quantity")}
              className={`${input} text-right tabular-nums`}
              type="number"
              min="0.001"
              step="0.001"
              value={quantity}
              disabled={saving}
              onChange={(event) => setQuantity(event.target.value)}
              onBlur={save}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  save();
                }
              }}
            />
          ) : (
            <div className="text-right tabular-nums">
              {formatQuantity(Number(item.quantity))}
            </div>
          )}
        </td>
        <td className="w-28 px-2 py-2">
          {editable ? (
            <input
              aria-label={biText("billpage.rate")}
              className={`${input} text-right tabular-nums`}
              type="number"
              min="0"
              step="0.01"
              value={rate}
              disabled={saving}
              onChange={(event) => setRate(event.target.value)}
              onBlur={save}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  save();
                }
              }}
            />
          ) : (
            <div className="text-right tabular-nums">
              {item.rate != null ? formatPKR(item.rate) : "—"}
            </div>
          )}
        </td>
        <td className="w-36 px-2 py-2">
          {editable ? (
            <select
              aria-label={biText("billpage.method")}
              className={input}
              value={method}
              disabled={saving}
              onChange={(event) =>
                setMethod(event.target.value as InayatMethod | "")
              }
              onBlur={save}
            >
              <option value="">{biText("billpage.none")}</option>
              <option value="per_unit">{biText("billpage.perUnit")}</option>
              <option value="percent">%</option>
              <option value="fixed_total">{biText("billpage.fixedTotal")}</option>
            </select>
          ) : (
            <div>{method || "—"}</div>
          )}
        </td>
        <td className="w-24 px-2 py-2">
          {editable ? (
            <input
              aria-label={biText("billpage.value")}
              className={`${input} text-right tabular-nums`}
              inputMode="decimal"
              value={inayatValue}
              disabled={saving || !method}
              onChange={(event) => setInayatValue(event.target.value)}
              onBlur={save}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  save();
                }
              }}
            />
          ) : (
            <div className="text-right tabular-nums">
              {method ? inayatValue : "—"}
            </div>
          )}
        </td>
        <td className="w-28 px-2 py-2 text-right tabular-nums">
          {formatPKR(item.inayat_sale_amount)}
        </td>
        <td className="w-32 px-2 py-2 text-right font-medium tabular-nums">
          {formatPKR(item.displayed_sales_amount)}
        </td>
        <td className="w-20 px-2 py-2 text-right">
          {editable && (
            <button
              type="button"
              className={btnDanger}
              disabled={saving}
              onClick={remove}
            >
              <Bi k="billpage.delete" layout="stacked" />
            </button>
          )}
        </td>
      </tr>
      {(error || dirty) && (
        <tr>
          <td colSpan={9} className="px-2 pb-2 text-xs">
            {error ? (
              <span className="text-red-600">{error}</span>
            ) : (
              <span className="text-amber-600"><Bi k="billpage.unsavedChanges" /></span>
            )}
          </td>
        </tr>
      )}
    </>
  );
}

function NewIncomingRow({
  billId,
  paymentType,
  purchaserId,
  products,
  units,
  defaultUnit,
  disabled,
  onAdded,
  onCancel,
  onComplete,
  onSavingChange,
}: {
  billId: string;
  paymentType: BillPaymentType;
  purchaserId: string | null;
  products: StockProduct[];
  units: StockUnit[];
  defaultUnit: string;
  disabled: boolean;
  onAdded: (result: BillIncomingWriteResult) => void;
  onCancel: () => void;
  onComplete: () => void;
  onSavingChange: (saving: boolean) => void;
}) {
  const [nextKey, setNextKey] = useState(1);
  const [rows, setRows] = useState<IncomingDraft[]>([emptyRow(defaultUnit, 0)]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const nagProducts = products.filter((p) =>
    ["nag", "nags"].includes(p.unit_code.trim().toLowerCase())
  );

  function updateRow(key: number, patch: Partial<IncomingDraft>) {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row))
    );
  }

  async function submit() {
    const entered = rows.filter(
      (row) =>
        row.productId ||
        row.customCode.trim() ||
        row.customName.trim() ||
        row.quantity.trim() ||
        row.rate.trim()
    );
    if (entered.length === 0) {
      setError("Add at least one product with quantity.");
      return;
    }
    if (paymentType === "credit" && !purchaserId) {
      setError("Select a purchaser for credit sales.");
      return;
    }
    for (const row of entered) {
      const isCustom = row.productId === CUSTOM_PRODUCT;
      const product = nagProducts.find((candidate) => candidate.id === row.productId);
      const name = isCustom ? row.customName.trim() : product?.name_en ?? "";
      const code = isCustom ? row.customCode.trim() : "";
      const unit = isCustom
        ? row.customUnit.trim() || defaultUnit
        : product?.unit_code ?? "";
      const qty = Number(row.quantity);
      const rate = row.rate.trim();
      if (
        !name ||
        (isCustom && !code) ||
        !unit ||
        !row.quantity.trim() ||
        !Number.isFinite(qty) ||
        qty <= 0 ||
        (rate !== "" && (!/^\d{1,12}(\.\d{1,2})?$/.test(rate) || Number(rate) < 0))
      ) {
        setError("Add a product (from stock or a new product with code), a positive quantity, and a valid rate.");
        return;
      }
    }
    setSaving(true);
    onSavingChange(true);
    setError(null);
    const submittedKeys = new Set<number>();
    let completed = false;
    try {
      for (const row of entered) {
        const isCustom = row.productId === CUSTOM_PRODUCT;
        const product = nagProducts.find((candidate) => candidate.id === row.productId);
        const base = {
          item_name: isCustom ? row.customName.trim() : product!.name_en,
          unit: isCustom ? row.customUnit.trim() || defaultUnit : product!.unit_code,
          quantity: row.quantity.trim(),
          rate: row.rate.trim() || "0",
          payment_type: paymentType,
          purchaser_id: paymentType === "credit" ? purchaserId : null,
        };
        const result = await addIncomingItem(
          billId,
          isCustom
            ? { ...base, create_product: true, product_code: row.customCode.trim() }
            : { ...base, product_id: row.productId }
        );
        submittedKeys.add(row.key);
        onAdded(result);
      }
      completed = true;
    } catch (err) {
      setRows((current) =>
        current.filter((row) => !submittedKeys.has(row.key))
      );
      setError(err instanceof ApiError ? err.message : "Could not add incoming goods.");
    } finally {
      setSaving(false);
      onSavingChange(false);
      if (completed) onComplete();
    }
  }

  return (
    <div className="mt-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
      <div className="mb-2 flex items-center justify-between">
        <div className="text-xs font-medium text-zinc-500">
          Add incoming products
        </div>
        <button
          type="button"
          className={btnSecondary}
          disabled={saving || disabled}
          onClick={() => {
            setRows((current) => [...current, emptyRow(defaultUnit, nextKey)]);
            setNextKey((key) => key + 1);
          }}
        >
          Add row
        </button>
      </div>
      {error && <p className="mb-2 text-xs text-red-600">{error}</p>}
      <div className="space-y-2">
        {rows.map((row, index) => {
          const isCustom = row.productId === CUSTOM_PRODUCT;
          const product = nagProducts.find((candidate) => candidate.id === row.productId);
          return (
            <div
              key={row.key}
              className="grid gap-2 rounded-md border border-zinc-200 p-3 sm:grid-cols-[minmax(0,2fr)_minmax(6rem,1fr)_minmax(6rem,1fr)_minmax(6rem,1fr)_auto] sm:items-end dark:border-zinc-700"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className={label} htmlFor={`in-new-product-${row.key}`}>
                    Product {index + 1}
                  </label>
                  {isCustom && (
                    <button
                      type="button"
                      className="mb-1 text-xs font-normal normal-case text-emerald-700 hover:underline dark:text-emerald-300"
                      onClick={() =>
                        updateRow(row.key, {
                          productId: "",
                          customCode: "",
                          customName: "",
                          customUnit: defaultUnit,
                        })
                      }
                    >
                      Choose from stock
                    </button>
                  )}
                </div>
                {isCustom ? (
                  <div className="space-y-2">
                    <input
                      className={input}
                      value={row.customCode}
                      disabled={saving}
                      onChange={(event) =>
                        updateRow(row.key, { customCode: event.target.value })
                      }
                      placeholder="Product code *"
                    />
                    <input
                      id={`in-new-product-${row.key}`}
                      className={input}
                      value={row.customName}
                      disabled={saving}
                      onChange={(event) =>
                        updateRow(row.key, { customName: event.target.value })
                      }
                      placeholder="Product name *"
                    />
                  </div>
                ) : (
                  <select
                    id={`in-new-product-${row.key}`}
                    className={input}
                    value={row.productId}
                    disabled={saving || disabled}
                    onChange={(event) =>
                      updateRow(row.key, {
                        productId: event.target.value,
                        ...(event.target.value === CUSTOM_PRODUCT
                          ? { customUnit: defaultUnit }
                          : {}),
                      })
                    }
                  >
                    <option value="">Select product...</option>
                    {nagProducts.map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.code} - {candidate.name_en}
                      </option>
                    ))}
                    <option value={CUSTOM_PRODUCT}>+ Add product not in stock</option>
                  </select>
                )}
              </div>
              <div>
                <label className={label} htmlFor={`in-new-unit-${row.key}`}>Unit</label>
                {isCustom ? (
                  <select
                    id={`in-new-unit-${row.key}`}
                    className={input}
                    disabled={saving}
                    value={
                      units.some((u) => u.code === row.customUnit)
                        ? row.customUnit
                        : defaultUnit
                    }
                    onChange={(event) =>
                      updateRow(row.key, { customUnit: event.target.value })
                    }
                  >
                    {units.length === 0 ? (
                      <option value={defaultUnit}>{defaultUnit}</option>
                    ) : (
                      units.map((u) => (
                        <option key={u.id} value={u.code}>{u.code}</option>
                      ))
                    )}
                  </select>
                ) : (
                  <div className="rounded-md border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-700">
                    {product?.unit_code ?? "—"}
                  </div>
                )}
              </div>
              <div>
                <label className={label} htmlFor={`in-new-qty-${row.key}`}>Nags</label>
                <input
                  id={`in-new-qty-${row.key}`}
                  className={`${input} text-right tabular-nums`}
                  type="number"
                  min="0.001"
                  step="0.001"
                  value={row.quantity}
                  disabled={saving}
                  onChange={(event) =>
                    updateRow(row.key, { quantity: event.target.value })
                  }
                />
              </div>
              <div>
                <label className={label} htmlFor={`in-new-rate-${row.key}`}>Rate</label>
                <input
                  id={`in-new-rate-${row.key}`}
                  className={`${input} text-right tabular-nums`}
                  type="number"
                  min="0"
                  step="0.01"
                  value={row.rate}
                  disabled={saving}
                  onChange={(event) =>
                    updateRow(row.key, { rate: event.target.value })
                  }
                />
              </div>
              <button
                type="button"
                className={btnSecondary}
                disabled={saving}
                onClick={() =>
                  setRows((current) =>
                    current.filter((candidate) => candidate.key !== row.key)
                  )
                }
              >
                Remove
              </button>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <button
          type="button"
          className={btnSecondary}
          disabled={saving}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className={btnPrimary}
          disabled={saving || disabled}
          onClick={submit}
        >
          {saving ? "Saving..." : "Add incoming goods"}
        </button>
      </div>
    </div>
  );
}

export function VehicleIncomingSection({
  bill,
  editable,
}: {
  bill: BillDetail;
  editable: boolean;
}) {
  const queryClient = useQueryClient();
  const items = bill.vehicle_incoming_items ?? [];
  const [addProductOpen, setAddProductOpen] = useState(false);
  const [newPaymentType, setNewPaymentType] = useState<BillPaymentType>("cash");
  const [newPurchaser, setNewPurchaser] = useState<Purchaser | null>(null);
  const [addingProduct, setAddingProduct] = useState(false);
  const [groupErrors, setGroupErrors] = useState<Record<string, string>>({});

  const stockProducts = useQuery({
    queryKey: ["stock-products", "vehicle-bill-incoming"],
    queryFn: () => listStockProducts({ page: 1, limit: 100 }),
    enabled: editable && Boolean(bill.vehicle_id),
  });
  const stockUnits = useQuery({
    queryKey: ["stock-units"],
    queryFn: listStockUnits,
    enabled: editable && Boolean(bill.vehicle_id),
  });

  const products = stockProducts.data?.rows ?? [];
  const units = stockUnits.data ?? [];
  const defaultUnit =
    units.find((u) => u.code.toLowerCase() === "nag")?.code ??
    units[0]?.code ??
    "nag";

  const groups = groupIncoming(items);
  const creditGroups = groups.filter((group) => group.paymentType === "credit");
  const cashGroup = groups.find((group) => group.key === "cash");

  function onChanged(result: BillIncomingWriteResult) {
    applyIncomingWriteResult(queryClient, bill.id, result);
    queryClient.invalidateQueries({ queryKey: ["stock-products"] });
  }

  async function updateGroupPurchaser(
    group: IncomingGroup,
    purchaser: Purchaser | null
  ) {
    if (!editable || group.paymentType !== "credit") return;
    if (
      purchaser &&
      group.items.every((item) => item.purchaser_id === purchaser.id)
    ) {
      return;
    }
    try {
      for (const item of group.items) {
        onChanged(
          await updateIncomingItem(bill.id, item.id, {
            payment_type: purchaser ? "credit" : "cash",
            purchaser_id: purchaser?.id ?? null,
          })
        );
      }
      setGroupErrors((errors) => {
        const next = { ...errors };
        delete next[group.key];
        return next;
      });
    } catch (err) {
      queryClient.invalidateQueries({ queryKey: ["bill", bill.id] });
      setGroupErrors((errors) => ({
        ...errors,
        [group.key]:
          err instanceof ApiError
            ? err.message
            : biText("billpage.couldNotUpdatePurchaserGroup"),
      }));
    }
  }

  function renderGroupTable(group: IncomingGroup) {
    const groupTotal = group.items.reduce(
      (total, item) => total + Number(item.displayed_sales_amount),
      0
    );
    const first = group.items[0];
    const displayPurchaser = first
      ? {
          id: first.purchaser_id ?? "",
          code: first.purchaser_code ?? first.purchaser_id ?? "",
          name: first.purchaser_name ?? biText("billpage.purchaser"),
        }
      : null;

    return (
      <section
        key={group.key}
        className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-700"
      >
        <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0 flex-1">
            {group.paymentType === "cash" ? (
              <div>
                <h3 className="font-medium"><Bi k="billpage.naqadSales" /></h3>
                <span className="mt-1 inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                  <Bi k="billpage.cash" />
                </span>
              </div>
            ) : (
              <>
                <h3 className="mb-1 font-medium">
                  {displayPurchaser?.name ?? biText("billpage.purchaserSales")}
                </h3>
                <span className="mb-2 inline-flex rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-800 dark:bg-sky-900/40 dark:text-sky-200">
                  <Bi k="billpage.creditType" />
                </span>
                {editable ? (
                  <PurchaserCombobox
                    value={displayPurchaser}
                    onChange={(value) => void updateGroupPurchaser(group, value)}
                  />
                ) : group.purchaserId ? (
                  <div className="text-sm">
                    <Link
                      className="text-emerald-700 underline dark:text-emerald-400"
                      href={`/ledgers/purchasers/${group.purchaserId}`}
                    >
                      {displayPurchaser?.code} · {displayPurchaser?.name}
                    </Link>
                  </div>
                ) : (
                  <div className="text-sm text-red-600">
                    <Bi k="billpage.creditSalesNeedPurchaser" />
                  </div>
                )}
                {groupErrors[group.key] && (
                  <p className="mt-1 text-xs text-red-600">
                    {groupErrors[group.key]}
                  </p>
                )}
              </>
            )}
          </div>
          <div className="text-sm md:text-right">
            <div className="text-xs text-zinc-500">
              <Bi k="billpage.displayedAmount" />
            </div>
            <div className="font-semibold tabular-nums">
              {formatPKR(groupTotal.toFixed(2))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                <th className="px-2 py-2 font-medium"><Bi k="billpage.product" layout="stacked" /></th>
                <th className="px-2 py-2 font-medium">Unit</th>
                <th className="px-2 py-2 text-right font-medium">Nags</th>
                <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.rate" layout="stacked" /></th>
                <th className="px-2 py-2 font-medium"><Bi k="billpage.method" layout="stacked" /></th>
                <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.value" layout="stacked" /></th>
                <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.inayatTotal" layout="stacked" /></th>
                <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.displayedAmount" layout="stacked" /></th>
                <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.actions" layout="stacked" /></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {group.items.map((item) => (
                <IncomingRow
                  key={`${item.id}:${item.bill_item_updated_at ?? ""}`}
                  billId={bill.id}
                  item={item}
                  editable={editable}
                  onChanged={onChanged}
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  const rateTotal = items.reduce((sum, item) => {
    const n = Number(item.rate);
    return sum +
      (item.rate != null && String(item.rate).trim() !== "" && Number.isFinite(n)
        ? n
        : 0);
  }, 0);

  return (
    <section className={`${card} p-4`}>
      <div className="flex flex-col gap-3 border-b border-zinc-200 pb-3 sm:flex-row sm:items-start sm:justify-between dark:border-zinc-800">
        <div>
          <h2 className="text-base font-semibold">Vehicle / Incoming goods</h2>
          <p className="mt-1 text-xs text-zinc-500">
            Incoming goods are the sale lines of this bill. Purchaser groups and Inayat are set here.
          </p>
        </div>
        <div className="text-right">
          <div className="text-xs uppercase tracking-wide text-zinc-500">
            Gross amount
          </div>
          <div className="text-xl font-semibold tabular-nums">
            {formatPKR(bill.gross_amount)}
          </div>
        </div>
      </div>

      <div className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
        <div>
          <div className="text-xs font-medium text-zinc-500"><Bi k="billpage.vehicleNumberLabel" /></div>
          <div className="font-medium">{bill.vehicle?.vehicle_number || "—"}</div>
        </div>
        <div>
          <div className="text-xs font-medium text-zinc-500"><Bi k="billpage.marka" /></div>
          <div>{bill.vehicle?.marka || "—"}</div>
        </div>
        <div>
          <div className="text-xs font-medium text-zinc-500"><Bi k="billpage.arrivalDate" /></div>
          <div>{bill.vehicle?.arrival_date ? formatDate(bill.vehicle.arrival_date) : "—"}</div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-end gap-x-6 gap-y-1 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900/40">
        <span className="text-zinc-600 dark:text-zinc-300">
          Total rate: <span className="font-semibold tabular-nums">{formatPKR(rateTotal.toFixed(2))}</span>
        </span>
        <span className="text-zinc-600 dark:text-zinc-300">
          Sum (qty × rate): <span className="font-semibold tabular-nums">{formatPKR(bill.actual_sales_total)}</span>
        </span>
        <span className="text-zinc-600 dark:text-zinc-300">
          Inayat: <span className="font-semibold tabular-nums">{formatPKR(bill.inayat_sale_total)}</span>
        </span>
        <span className="text-zinc-600 dark:text-zinc-300">
          Deductions: <span className="font-semibold tabular-nums">{formatPKR(bill.total_deductions)}</span>
        </span>
        <span className="text-zinc-600 dark:text-zinc-300">
          Net: <span className="font-semibold tabular-nums">{formatPKR(bill.net_amount)}</span>
        </span>
        <span className="text-zinc-600 dark:text-zinc-300">
          Laaga (per nag): <span className="font-semibold tabular-nums">{formatPKR(bill.laaga_amount)}</span>
        </span>
      </div>

      {editable && (
        <div className="mt-4">
          {!addProductOpen ? (
            <button
              type="button"
              className={btnSecondary}
              onClick={() => setAddProductOpen(true)}
            >
              + Add product
            </button>
          ) : (
            <section className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-700">
              <h3 className="mb-3 text-sm font-semibold">Add incoming products</h3>
              <div className="mb-3 grid gap-3 sm:grid-cols-2">
                {newPaymentType === "credit" && (
                  <PurchaserCombobox
                    value={newPurchaser}
                    onChange={setNewPurchaser}
                    disabled={addingProduct}
                  />
                )}
              </div>
              {stockProducts.isError && (
                <p className="mb-3 text-sm text-red-600">
                  Product list unavailable. You can still add a new product.
                </p>
              )}
              <NewIncomingRow
                billId={bill.id}
                paymentType={newPaymentType}
                purchaserId={newPurchaser?.id ?? null}
                products={products}
                units={units}
                defaultUnit={defaultUnit}
                disabled={stockProducts.isPending}
                onAdded={onChanged}
                onCancel={() => {
                  setAddProductOpen(false);
                  setNewPaymentType("cash");
                  setNewPurchaser(null);
                }}
                onComplete={() => {
                  setAddProductOpen(false);
                  setNewPaymentType("cash");
                  setNewPurchaser(null);
                }}
                onSavingChange={setAddingProduct}
              />
            </section>
          )}
        </div>
      )}

      <div className="mt-4 space-y-3">
        {creditGroups.map((group) => renderGroupTable(group))}
        {cashGroup && renderGroupTable(cashGroup)}
        {groups.length === 0 && !addProductOpen && (
          <p className="rounded-md border border-dashed border-zinc-300 px-3 py-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
            No incoming products yet. Select “Add product” to get started.
          </p>
        )}
      </div>
    </section>
  );
}
