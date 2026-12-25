"use client";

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
import type {
  BillDetail,
  BillIncomingWriteResult,
  InayatMethod,
  VehicleIncomingItem,
} from "@/lib/api/types";
import { ApiError } from "@/lib/api/client";
import { displayDecimal, formatDate, formatPKR } from "@/lib/format";
import { Bi, biText } from "@/lib/i18n/bi";
import { btnDanger, btnPrimary, btnSecondary, card, input, label } from "./ui";

const CUSTOM_PRODUCT = "__custom__";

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
  const [quantity, setQuantity] = useState(displayDecimal(item.quantity));
  const [rate, setRate] = useState(displayDecimal(item.rate ?? ""));
  const [method, setMethod] = useState<InayatMethod | "">(
    item.inayat_sale_method ?? ""
  );
  const [inayatValue, setInayatValue] = useState(displayDecimal(item.inayat_sale_value ?? "0"));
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
            <div className="text-xs text-zinc-500">(اسٹاک میں نہیں)</div>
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
              {item.rate_with_inayat != null ? formatPKR(item.rate_with_inayat) : "?"}
            </div>
          )}
        </td>
        {editable && <>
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
        </>}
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
  products,
  units,
  defaultUnit,
  disabled,
  onAdded,
  onCancel,
  onComplete,
}: {
  billId: string;
  products: StockProduct[];
  units: StockUnit[];
  defaultUnit: string;
  disabled: boolean;
  onAdded: (result: BillIncomingWriteResult) => void;
  onCancel: () => void;
  onComplete: () => void;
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
      setError("کم از کم ایک شے کی مقدار درج کریں۔");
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
      setError(err instanceof ApiError ? err.message : "مال کی آمد درج نہیں ہو سکی۔");
    } finally {
      setSaving(false);
      if (completed) onComplete();
    }
  }

  return (
    <div className="mt-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
      <div className="mb-2 flex items-center justify-between">
        <div className="text-xs font-medium text-zinc-500">
          {biText("screen.addIncomingProducts")}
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
          {biText("billpage.addRow")}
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
                    {biText("product.title")} {index + 1}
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
                      {biText("screen.chooseFromStock")}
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
                      placeholder={biText("screen.productCodeLabel")}
                    />
                    <input
                      id={`in-new-product-${row.key}`}
                      className={input}
                      value={row.customName}
                      disabled={saving}
                      onChange={(event) =>
                        updateRow(row.key, { customName: event.target.value })
                      }
                      placeholder={biText("screen.productName")}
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
                    <option value="">{biText("billpage.selectProduct")}</option>
                    {nagProducts.map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.code} - {candidate.name_en}
                      </option>
                    ))}
                    <option value={CUSTOM_PRODUCT}>+ نئی شے</option>
                  </select>
                )}
              </div>
              <div>
                <label className={label} htmlFor={`in-new-unit-${row.key}`}>{biText("product.unit")}</label>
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
                <label className={label} htmlFor={`in-new-qty-${row.key}`}>{biText("unit.nags")}</label>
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
                <label className={label} htmlFor={`in-new-rate-${row.key}`}>{biText("field.rate")}</label>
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
                {biText("billpage.removeItemConfirm")}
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
          {biText("action.cancel")}
        </button>
        <button
          type="button"
          className={btnPrimary}
          disabled={saving || disabled}
          onClick={submit}
        >
          {saving ? biText("screen.savingStock") : biText("wizard.addIncoming")}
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

  function onChanged(result: BillIncomingWriteResult) {
    applyIncomingWriteResult(queryClient, bill.id, result);
    queryClient.invalidateQueries({ queryKey: ["stock-products"] });
  }

  function renderProducts() {
    return (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                <th className="px-2 py-2 font-medium"><Bi k="billpage.product" layout="stacked" /></th>
                <th className="px-2 py-2 font-medium">{biText("product.unit")}</th>
                <th className="px-2 py-2 text-right font-medium">{biText("unit.nags")}</th>
                <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.rate" layout="stacked" /></th>
                {editable && <>
                <th className="px-2 py-2 font-medium"><Bi k="billpage.method" layout="stacked" /></th>
                <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.value" layout="stacked" /></th>
                <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.inayatTotal" layout="stacked" /></th>
                </>}
                <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.displayedAmount" layout="stacked" /></th>
                <th className="px-2 py-2 text-right font-medium"><Bi k="billpage.actions" layout="stacked" /></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {items.map((item) => (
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
    );
  }

  return (
    <section className={`${card} p-4`}>
      <div className="flex flex-col gap-3 border-b border-zinc-200 pb-3 sm:flex-row sm:items-start sm:justify-between dark:border-zinc-800">
        <div>
          <h2 className="text-base font-semibold">{biText("screen.vehicleIncomingGoods")}</h2>
        </div>
        <div className="text-right">
          <div className="text-xs uppercase tracking-wide text-zinc-500">
            {biText("sales.gross")}
          </div>
          <div className="text-xl font-semibold tabular-nums">
            {formatPKR(editable ? bill.actual_sales_total : bill.displayed_sales_total)}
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


      {editable && (
        <div className="mt-4">
          {!addProductOpen ? (
            <button
              type="button"
              className={btnSecondary}
              onClick={() => setAddProductOpen(true)}
            >
              + شے شامل کریں
            </button>
          ) : (
            <section className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-700">
              <h3 className="mb-3 text-sm font-semibold">{biText("screen.addIncomingProducts")}</h3>
              {stockProducts.isError && (
                <p className="mb-3 text-sm text-red-600">
                  {biText("screen.productListUnavailableYouCanStillAddANewProduct")}
                </p>
              )}
              <NewIncomingRow
                billId={bill.id}
                products={products}
                units={units}
                defaultUnit={defaultUnit}
                disabled={stockProducts.isPending}
                onAdded={onChanged}
                onCancel={() => {
                  setAddProductOpen(false);
                }}
                onComplete={() => {
                  setAddProductOpen(false);
                }}
              />
            </section>
          )}
        </div>
      )}

      <div className="mt-4 space-y-3">
        {items.length > 0 && renderProducts()}
        {items.length === 0 && !addProductOpen && (
          <p className="rounded-md border border-dashed border-zinc-300 px-3 py-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
            {biText("screen.noIncomingProductsYetSelectAddProductToGetStarted")}
          </p>
        )}
      </div>
    </section>
  );
}
