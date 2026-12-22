"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addItem,
  deleteItem,
  getPurchaserSummary,
  updateItem,
  type CreateItemInput,
  type UpdateItemInput,
} from "@/lib/api/bills";
import { ApiError } from "@/lib/api/client";
import type {
  BillDetail,
  BillItem,
  BillPaymentType,
  BillPurchaserSummaryRow,
  BillWriteResult,
} from "@/lib/api/types";
import { listStockProducts, type StockProduct } from "@/lib/api/stock";
import type { Purchaser } from "@/lib/api/purchasers";
import { formatPKR } from "@/lib/format";
import { Bi, biText } from "@/lib/i18n/bi";
import { PurchaserCombobox } from "./purchaser-combobox";
import { btnDanger, btnSecondary, card, input } from "./ui";

type Props = {
  bill: BillDetail;
  editable: boolean;
  onChanged: (result: BillWriteResult, removedId?: string) => void;
};

type SalesGroup = {
  key: string;
  paymentType: BillPaymentType;
  purchaserId: string | null;
  items: BillItem[];
};

type PendingPurchaserGroup = {
  key: number;
  purchaser: Purchaser | null;
  error: string | null;
};

function isNagUnit(unit: string | null | undefined): boolean {
  return ["nag", "nags"].includes((unit ?? "").trim().toLowerCase());
}

function formatQuantity(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return value.toFixed(3).replace(/\.?0+$/, "") || "0";
}

function groupSales(items: BillItem[]): SalesGroup[] {
  const grouped = new Map<string, SalesGroup>();
  for (const item of items) {
    const paymentType =
      item.payment_type ?? (item.purchaser_id ? "credit" : "cash");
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

function purchaserValue(
  purchaserId: string,
  rows: BillPurchaserSummaryRow[]
) {
  const summary = rows.find((row) => row.purchaser_id === purchaserId);
  return {
    id: purchaserId,
    code: summary?.purchaser_code ?? purchaserId,
    name: summary?.purchaser_name ?? biText("billpage.loadingPurchaser"),
  };
}

function NumericSummary({
  labelText,
  value,
  money = false,
}: {
  labelText: string;
  value: string;
  money?: boolean;
}) {
  return (
    <div className="rounded-md border border-zinc-200 p-3 dark:border-zinc-700">
      <dt className="text-xs text-zinc-500">{labelText}</dt>
      <dd className="mt-1 text-sm font-semibold tabular-nums">
        {money ? formatPKR(value) : value}
      </dd>
    </div>
  );
}

function VehicleSaleRow({
  billId,
  item,
  products,
  editable,
  onChanged,
}: {
  billId: string;
  item: BillItem;
  products: StockProduct[];
  editable: boolean;
  onChanged: (result: BillWriteResult, removedId?: string) => void;
}) {
  const [productId, setProductId] = useState(item.product_id ?? "");
  const [name, setName] = useState(item.item_name);
  const [quantity, setQuantity] = useState(item.quantity);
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
    productId !== (item.product_id ?? "") ||
    name.trim() !== item.item_name ||
    quantity.trim() !== item.quantity ||
    rate.trim() !== item.rate;

  async function save() {
    if (!editable || !dirty) return;
    const fields: UpdateItemInput = {};
    if (productId !== (item.product_id ?? "")) {
      const product = products.find((candidate) => candidate.id === productId);
      if (!product) {
        setError(biText("billpage.chooseValidNagsProduct"));
        return;
      }
      fields.product_id = product.id;
      fields.unit = product.unit_code;
      if (name.trim() === item.item_name) fields.item_name = product.name_en;
    }
    if (name.trim() !== item.item_name) fields.item_name = name.trim();
    if (quantity.trim() !== item.quantity) fields.quantity = quantity.trim();
    if (rate.trim() !== item.rate) fields.rate = rate.trim();

    setError(null);
    try {
      await update.mutateAsync(fields);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : biText("billpage.couldNotSaveSalesRow"));
    }
  }

  async function removeItem() {
    if (!window.confirm(biText("billpage.removeSaleConfirm").replace("{name}", item.item_name))) return;
    setError(null);
    try {
      await remove.mutateAsync();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : biText("billpage.couldNotRemoveSalesRow"));
    }
  }

  const selectedProduct = products.find((product) => product.id === productId);
  const numericTotal = Number(quantity) * Number(rate);
  const total =
    quantity.trim() &&
    rate.trim() &&
    Number.isFinite(numericTotal) &&
    numericTotal >= 0
      ? numericTotal.toFixed(2)
      : item.displayed_sales_amount;
  const saving = update.isPending || remove.isPending;

  return (
    <>
      <tr className={saving ? "opacity-60" : undefined}>
        <td className="min-w-52 px-2 py-2">
          {editable ? (
            <>
              <select
                className={`${input} mb-1`}
                aria-label={biText("billpage.productFor").replace("{name}", item.item_name)}
                value={productId}
                onChange={(event) => {
                  const nextId = event.target.value;
                  const nextProduct = products.find(
                    (product) => product.id === nextId
                  );
                  setProductId(nextId);
                  if (nextProduct) setName(nextProduct.name_en);
                }}
                onBlur={save}
              >
                <option value="">{biText("billpage.selectProduct")}</option>
                {productId && !selectedProduct && (
                  <option value={productId}>{item.item_name}</option>
                )}
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.code} · {product.name_en}
                  </option>
                ))}
              </select>
              <input
                className={input}
                aria-label={biText("billpage.salesItemName").replace("{name}", item.item_name)}
                value={name}
                onChange={(event) => setName(event.target.value)}
                onBlur={save}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    save();
                  }
                }}
              />
            </>
          ) : (
            <div className="font-medium">{item.item_name}</div>
          )}
        </td>
        <td className="w-28 px-2 py-2">
          {editable ? (
            <input
              className={`${input} text-right tabular-nums`}
              type="number"
              min="0.001"
              step="0.001"
              aria-label={biText("billpage.quantity")}
              value={quantity}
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
            <div className="text-right tabular-nums">{item.quantity}</div>
          )}
          <div className="mt-1 text-right text-xs text-zinc-500">
            {item.unit ?? biText("unit.nag")}
          </div>
        </td>
        <td className="w-32 px-2 py-2">
          {editable ? (
            <input
              className={`${input} text-right tabular-nums`}
              type="number"
              min="0"
              step="0.01"
              aria-label={biText("billpage.rateFor").replace("{name}", item.item_name)}
              value={rate}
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
            <div className="text-right tabular-nums">{formatPKR(item.rate)}</div>
          )}
        </td>
        <td className="whitespace-nowrap px-2 py-2 text-right font-medium tabular-nums">
          {formatPKR(total)}
        </td>
        <td className="px-2 py-2 text-right">
          {editable && (
            <button
              type="button"
              className={btnDanger}
              disabled={saving}
              onClick={removeItem}
            >
              <Bi k="billpage.removeItemConfirm" layout="stacked" />
            </button>
          )}
        </td>
      </tr>
      {(error || dirty) && (
        <tr>
          <td colSpan={5} className="px-2 pb-2 text-xs">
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

function NewVehicleSaleRow({
  billId,
  products,
  paymentType,
  purchaserId,
  disabled,
  onAdded,
}: {
  billId: string;
  products: StockProduct[];
  paymentType: BillPaymentType;
  purchaserId: string | null;
  disabled: boolean;
  onAdded: (result: BillWriteResult) => void;
}) {
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [rate, setRate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const product = products.find((candidate) => candidate.id === productId);
  const numericTotal = Number(quantity) * Number(rate);
  const total =
    quantity.trim() &&
    rate.trim() &&
    Number.isFinite(numericTotal) &&
    numericTotal >= 0
      ? numericTotal.toFixed(2)
      : "0.00";

  const create = useMutation({
    mutationFn: (payload: CreateItemInput) => addItem(billId, payload),
    onSuccess: (result) => {
      onAdded(result);
      setProductId("");
      setQuantity("");
      setRate("");
      setError(null);
    },
  });

  async function submit() {
    if (!product || !quantity.trim() || !rate.trim()) {
      setError(biText("billpage.chooseProductAndRate"));
      return;
    }
    const qty = Number(quantity);
    const unitRate = Number(rate);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError("Quantity must be greater than 0.");
      return;
    }
    if (!Number.isFinite(unitRate) || unitRate < 0) {
      setError(biText("billpage.rateMustBeZeroOrMore"));
      return;
    }
    if (paymentType === "credit" && !purchaserId) {
      setError(biText("billpage.selectActivePurchaser"));
      return;
    }

    setError(null);
    try {
      await create.mutateAsync({
        product_id: product.id,
        item_name: product.name_en,
        unit: product.unit_code,
        quantity: quantity.trim(),
        rate: rate.trim(),
        payment_type: paymentType,
        purchaser_id: purchaserId,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : biText("billpage.couldNotAddSalesRow"));
    }
  }

  return (
    <>
      <tr className="bg-zinc-50/60 dark:bg-zinc-950/40">
        <td className="min-w-52 px-2 py-2">
          <select
            className={input}
            aria-label={biText("billpage.newSalesProduct")}
            value={productId}
            disabled={disabled || create.isPending}
            onChange={(event) => setProductId(event.target.value)}
          >
            <option value="">{biText("billpage.selectProduct")}</option>
            {products.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.code} · {candidate.name_en}
              </option>
            ))}
          </select>
        </td>
        <td className="w-28 px-2 py-2">
          <input
            className={`${input} text-right tabular-nums`}
            type="number"
            min="0.001"
            step="0.001"
            aria-label={biText("billpage.quantity")}
            placeholder="0"
            value={quantity}
            disabled={disabled || create.isPending}
            onChange={(event) => setQuantity(event.target.value)}
          />
          <div className="mt-1 text-right text-xs text-zinc-500">
            {product?.unit_code ?? "unit"}
          </div>
        </td>
        <td className="w-32 px-2 py-2">
          <input
            className={`${input} text-right tabular-nums`}
            type="number"
            min="0"
            step="0.01"
            aria-label={biText("billpage.saleRate")}
            placeholder="0.00"
            value={rate}
            disabled={disabled || create.isPending}
            onChange={(event) => setRate(event.target.value)}
          />
        </td>
        <td className="px-2 py-2 text-right text-xs tabular-nums">
          {formatPKR(total)}
        </td>
        <td className="px-2 py-2 text-right">
          <button
            type="button"
            className={btnSecondary}
            disabled={disabled || create.isPending}
            onClick={submit}
          >
            {create.isPending ? <Bi k="billpage.adding" layout="stacked" /> : <Bi k="billpage.addRow" layout="stacked" />}
          </button>
        </td>
      </tr>
      {error && (
        <tr>
          <td colSpan={5} className="px-2 pb-2 text-xs text-red-600">
            {error}
          </td>
        </tr>
      )}
    </>
  );
}

export function VehicleBillSalesSection({
  bill,
  editable,
  onChanged,
}: Props) {
  const queryClient = useQueryClient();
  const [pendingPurchasers, setPendingPurchasers] = useState<
    PendingPurchaserGroup[]
  >([]);
  const [groupErrors, setGroupErrors] = useState<Record<string, string>>({});
  const [nextGroupKey, setNextGroupKey] = useState(1);
  const [showNaqad, setShowNaqad] = useState(false);

  const productsQuery = useQuery({
    queryKey: ["stock-products", "vehicle-bill-sales"],
    queryFn: () => listStockProducts({ page: 1, limit: 100 }),
    enabled: Boolean(bill.vehicle_id),
  });
  const purchaserSummary = useQuery({
    queryKey: ["bill-purchaser-summary", bill.id],
    queryFn: () => getPurchaserSummary(bill.id),
    enabled: Boolean(bill.vehicle_id),
  });

  const products = productsQuery.data?.rows ?? [];
  const summaryRows = purchaserSummary.data?.rows ?? [];
  const groups = groupSales(bill.items);
  const creditGroups = groups.filter((group) => group.paymentType === "credit");
  const cashGroup = groups.find((group) => group.paymentType === "cash");
  const showCashGroup = Boolean(cashGroup || showNaqad);

  const existingPurchaserIds = new Set(
    creditGroups.flatMap((group) => (group.purchaserId ? [group.purchaserId] : []))
  );

  function invalidatePurchaserSummary() {
    queryClient.invalidateQueries({
      queryKey: ["bill-purchaser-summary", bill.id],
    });
  }

  async function updatePurchaserGroup(
    group: SalesGroup,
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
        const result = await updateItem(bill.id, item.id, {
          purchaser_id: purchaser?.id ?? null,
          payment_type: purchaser ? "credit" : "cash",
        });
        onChanged(result);
      }
      setGroupErrors((errors) => {
        const next = { ...errors };
        delete next[group.key];
        return next;
      });
      invalidatePurchaserSummary();
    } catch (err) {
      queryClient.invalidateQueries({ queryKey: ["bill", bill.id] });
      invalidatePurchaserSummary();
      const message =
        err instanceof ApiError
          ? err.message
          : biText("billpage.couldNotUpdatePurchaserGroup");
      setGroupErrors((errors) => ({ ...errors, [group.key]: message }));
    }
  }

  function setPendingPurchaser(key: number, purchaser: Purchaser | null) {
    if (
      purchaser &&
      (existingPurchaserIds.has(purchaser.id) ||
        pendingPurchasers.some(
          (group) => group.key !== key && group.purchaser?.id === purchaser.id
        ))
    ) {
      setPendingPurchasers((rows) =>
        rows.map((row) =>
          row.key === key
            ? {
                ...row,
                error: biText("billpage.purchaserGroupExists"),
              }
            : row
        )
      );
      return;
    }
    setPendingPurchasers((rows) =>
      rows.map((row) =>
        row.key === key ? { ...row, purchaser, error: null } : row
      )
    );
  }

  const incomingByKey = new Map<
    string,
    { name: string; quantity: number; unit: string }
  >();
  for (const incoming of bill.vehicle_incoming_items ?? []) {
    const unit = String(incoming.unit ?? "").trim().toLowerCase();
    if (!isNagUnit(unit)) continue;
    const key = incoming.product_id
      ? `id:${incoming.product_id}`
      : `name:${String(incoming.item_name ?? "").trim().toLowerCase()}`;
    const current = incomingByKey.get(key);
    incomingByKey.set(key, {
      name: current?.name ?? incoming.item_name,
      quantity: (current?.quantity ?? 0) + Number(incoming.quantity),
      unit,
    });
  }
  const soldByKey = new Map<string, number>();
  for (const item of bill.items) {
    const unit = String(item.unit ?? "").trim().toLowerCase();
    if (!isNagUnit(unit)) continue;
    const idKey = item.product_id ? `id:${item.product_id}` : null;
    const nameKey = `name:${String(item.item_name ?? "").trim().toLowerCase()}`;
    const key =
      idKey &&
      incomingByKey.get(idKey)?.unit === unit
        ? idKey
        : incomingByKey.get(nameKey)?.unit === unit
          ? nameKey
          : idKey ?? nameKey;
    soldByKey.set(key, (soldByKey.get(key) ?? 0) + Number(item.quantity));
  }
  const summaryKeys = new Set([...incomingByKey.keys(), ...soldByKey.keys()]);
  const totalIncomingNags = [...incomingByKey.values()].reduce(
    (total, row) => total + row.quantity,
    0
  );
  const totalSoldNags = Number(bill.nags_sold_total ?? "0");
  const remainingNags = totalIncomingNags - totalSoldNags;

  function renderGroupRows(group: SalesGroup) {
    return group.items.map((item) => (
      <VehicleSaleRow
        key={`${item.id}:${item.updated_at}`}
        billId={bill.id}
        item={item}
        products={products}
        editable={editable}
        onChanged={(result, removedId) => {
          onChanged(result, removedId);
          invalidatePurchaserSummary();
        }}
      />
    ));
  }

  function renderGroupTable(
    paymentType: BillPaymentType,
    purchaserId: string | null,
    items: BillItem[],
    groupKey: string,
    onFirstAdd?: () => void
  ) {
    const total = items.reduce(
      (amount, item) => amount + Number(item.displayed_sales_amount),
      0
    );
    const summary = purchaserId
      ? summaryRows.find((row) => row.purchaser_id === purchaserId)
      : null;
    const purchaser = purchaserId
      ? purchaserValue(purchaserId, summaryRows)
      : null;
    const group = groups.find((candidate) => candidate.key === groupKey);

    return (
      <section
        key={groupKey}
        className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-700"
      >
        <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0 flex-1">
            {paymentType === "cash" ? (
              <div>
                <h3 className="font-medium"><Bi k="billpage.naqadSales" /></h3>
                <span className="mt-1 inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                  <Bi k="billpage.cash" />
                </span>
              </div>
            ) : (
              <>
                <h3 className="mb-1 font-medium">
                  {summary?.purchaser_name ?? purchaser?.name ?? biText("billpage.purchaserSales")}
                </h3>
                <span className="mb-2 inline-flex rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-800 dark:bg-sky-900/40 dark:text-sky-200">
                  <Bi k="billpage.creditType" />
                </span>
                {editable ? (
                  <PurchaserCombobox
                    value={purchaser}
                    onChange={(value) => {
                      if (group) void updatePurchaserGroup(group, value);
                    }}
                  />
                ) : (
                  <div className="text-sm">
                    {purchaserId ? (
                      <Link
                        className="text-emerald-700 underline dark:text-emerald-400"
                        href={`/ledgers/purchasers/${purchaserId}`}
                      >
                        {summary?.purchaser_code ?? purchaser?.code} ·{" "}
                        {summary?.purchaser_name ?? purchaser?.name}
                      </Link>
                    ) : (
                      <span className="text-red-600">
                        <Bi k="billpage.creditSalesNeedPurchaser" />
                      </span>
                    )}
                  </div>
                )}
                {groupErrors[groupKey] && (
                  <p className="mt-1 text-xs text-red-600">
                    {groupErrors[groupKey]}
                  </p>
                )}
              </>
            )}
          </div>
          <div className="text-sm md:text-right">
            <div className="text-xs text-zinc-500"><Bi k="billpage.displayedAmount" /></div>
            <div className="font-semibold tabular-nums">
              {formatPKR(total.toFixed(2))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                <th className="px-2 py-2 font-medium"><Bi k="billpage.product" layout="stacked" /></th>
                      <th className="w-28 px-2 py-2 text-right font-medium"><Bi k="billpage.quantity" layout="stacked" /></th>
                <th className="w-32 px-2 py-2 text-right font-medium"><Bi k="billpage.rate" layout="stacked" /></th>
                <th className="w-36 px-2 py-2 text-right font-medium"><Bi k="billpage.total" layout="stacked" /></th>
                <th className="w-24 px-2 py-2 text-right font-medium"><Bi k="billpage.actions" layout="stacked" /></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {items.length === 0 && !editable && (
                <tr>
                  <td colSpan={5} className="px-2 py-4 text-zinc-500">
                    <Bi k="billpage.noSalesRows" />
                  </td>
                </tr>
              )}
              {group && renderGroupRows(group)}
              {editable && (
                <NewVehicleSaleRow
                  billId={bill.id}
                  products={products}
                  paymentType={paymentType}
                  purchaserId={purchaserId}
                  disabled={
                    productsQuery.isPending ||
                    productsQuery.isError ||
                    products.length === 0 ||
                    (paymentType === "credit" && !purchaserId)
                  }
                  onAdded={(result) => {
                    onChanged(result);
                    invalidatePurchaserSummary();
                    onFirstAdd?.();
                  }}
                />
              )}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  return (
    <section className={`${card} p-4`}>
      <div className="flex flex-col gap-3 border-b border-zinc-200 pb-3 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800">
        <div>
          <h2 className="text-base font-semibold">
            <Bi k="billpage.purchaserWiseSales" />
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            <Bi k="billpage.creditSalesGrouped" />
          </p>
        </div>
        {editable && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={btnSecondary}
              onClick={() => {
                setPendingPurchasers((rows) => [
                  ...rows,
                  { key: nextGroupKey, purchaser: null, error: null },
                ]);
                setNextGroupKey((key) => key + 1);
              }}
            >
              <Bi k="billpage.addPurchaserGroup" layout="stacked" />
            </button>
            <button
              type="button"
              className={btnSecondary}
              onClick={() => setShowNaqad(true)}
            >
              <Bi k="billpage.addNaqad" layout="stacked" />
            </button>
          </div>
        )}
      </div>

      {productsQuery.isPending && (
        <p className="mt-3 text-sm text-zinc-500">Loading products...</p>
      )}
      {productsQuery.isError && (
        <p className="mt-3 text-sm text-red-600">
          Product list unavailable.
        </p>
      )}
      {purchaserSummary.isError && (
        <p className="mt-3 text-sm text-red-600">
          <Bi k="billpage.purchaserSummaryUnavailable" />
        </p>
      )}
      {productsQuery.isSuccess && products.length === 0 && editable && (
        <p className="mt-3 text-sm text-amber-700">
          No active stock products available. Add a product in Stock Ledger first.
        </p>
      )}

      <div className="mt-4 space-y-3">
        {creditGroups.map((group) =>
          renderGroupTable(
            "credit",
            group.purchaserId,
            group.items,
            group.key
          )
        )}
        {editable && pendingPurchasers.map((pending) => (
          <section
            key={`pending-${pending.key}`}
            className="rounded-lg border border-dashed border-zinc-300 p-3 dark:border-zinc-700"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-medium"><Bi k="billpage.newPurchaserSales" /></h3>
              <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-800 dark:bg-sky-900/40 dark:text-sky-200">
                <Bi k="billpage.creditType" />
              </span>
            </div>
            <PurchaserCombobox
              value={pending.purchaser}
              onChange={(value) => setPendingPurchaser(pending.key, value)}
            />
            {pending.error && (
              <p className="mt-1 text-xs text-red-600">{pending.error}</p>
            )}
            {pending.purchaser &&
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                      <th className="px-2 py-2 font-medium"><Bi k="billpage.product" layout="stacked" /></th>
                <th className="w-28 px-2 py-2 text-right font-medium"><Bi k="billpage.quantity" layout="stacked" /></th>
                      <th className="w-32 px-2 py-2 text-right font-medium"><Bi k="billpage.rate" layout="stacked" /></th>
                      <th className="w-36 px-2 py-2 text-right font-medium"><Bi k="billpage.total" layout="stacked" /></th>
                      <th className="w-24 px-2 py-2 text-right font-medium"><Bi k="billpage.actions" layout="stacked" /></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    <NewVehicleSaleRow
                      billId={bill.id}
                      products={products}
                      paymentType="credit"
                      purchaserId={pending.purchaser.id}
                      disabled={
                        !editable ||
                        productsQuery.isPending ||
                        productsQuery.isError ||
                        products.length === 0
                      }
                      onAdded={(result) => {
                        onChanged(result);
                        invalidatePurchaserSummary();
                        setPendingPurchasers((rows) =>
                          rows.filter((row) => row.key !== pending.key)
                        );
                      }}
                    />
                  </tbody>
                </table>
              </div>}
          </section>
        ))}
        {showCashGroup &&
          renderGroupTable(
            "cash",
            null,
            cashGroup?.items ?? [],
            "cash"
          )}
        {creditGroups.length === 0 &&
          pendingPurchasers.length === 0 &&
          !showCashGroup && (
            <p className="rounded-md border border-dashed border-zinc-300 px-3 py-6 text-center text-sm text-zinc-500 dark:border-zinc-700">
              <Bi k="billpage.addPurchaserOrNaqad" />
            </p>
          )}
      </div>

      <div className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
        <h3 className="mb-3 text-sm font-semibold"><Bi k="billpage.liveBillSummary" /></h3>
        <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <NumericSummary
            labelText={biText("billpage.totalNagsSold")}
            value={formatQuantity(totalSoldNags)}
          />
          <NumericSummary
            labelText={biText("billpage.cashSales")}
            value={bill.cash_sales_total ?? "0.00"}
            money
          />
          <NumericSummary
            labelText={biText("billpage.creditSales")}
            value={bill.credit_sales_total ?? "0.00"}
            money
          />
          <NumericSummary labelText={biText("billpage.gross")} value={bill.gross_amount} money />
          <NumericSummary
            labelText={biText("billpage.deductions")}
            value={bill.total_deductions}
            money
          />
          <NumericSummary labelText={biText("billpage.net")} value={bill.net_amount} money />
        </dl>

        <div className="mt-4 rounded-md border border-zinc-200 p-3 text-sm dark:border-zinc-700">
          <div className="flex flex-wrap justify-between gap-2">
            <span className="font-medium"><Bi k="billpage.incomingStockRemaining" /></span>
            <span
              className={
                remainingNags < 0
                  ? "font-semibold text-red-600"
                  : "font-semibold tabular-nums"
              }
            >
              {formatQuantity(remainingNags)} {biText("billpage.remaining")} {biText("billpage.remainingOf")}{" "}
              {formatQuantity(totalIncomingNags)}
            </span>
          </div>
          {summaryKeys.size > 0 ? (
            <ul className="mt-2 space-y-1 text-xs text-zinc-600 dark:text-zinc-300">
              {[...summaryKeys].map((key) => {
                const incoming = incomingByKey.get(key);
                const sold = soldByKey.get(key) ?? 0;
                const remaining = (incoming?.quantity ?? 0) - sold;
                return (
                  <li
                    key={key}
                    className="flex justify-between gap-3"
                  >
                    <span>{incoming?.name ?? biText("billpage.product")}</span>
                    <span
                      className={
                        remaining < 0 ? "font-medium text-red-600" : "tabular-nums"
                      }
                    >
                      {formatQuantity(sold)} sold ·{" "}
                      {formatQuantity(remaining)} remaining
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-1 text-xs text-zinc-500">
              No incoming nags have been recorded for this vehicle.
            </p>
          )}
          {(bill.vehicle_incoming_items ?? []).length > 0 && (
            <ul className="mt-2 space-y-1 border-t border-zinc-200 pt-2 text-xs text-zinc-600 dark:border-zinc-700 dark:text-zinc-300">
              {(bill.vehicle_incoming_items ?? []).map((incoming) => (
                <li key={incoming.id} className="flex justify-between gap-3">
                  <span>
                    {incoming.item_name}
                    {!incoming.product_id ? " (not in stock)" : ""}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {formatQuantity(Number(incoming.quantity))} {incoming.unit}
                    {incoming.rate != null && (
                      <> · <Bi k="billpage.rate" /> {incoming.rate}</>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
