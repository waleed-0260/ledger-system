"use client";

import { useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import {
  addItem,
  deleteItem,
  getBill,
  recalculate,
  updateItem,
  type UpdateItemInput,
} from "@/lib/api/bills";
import { ApiError } from "@/lib/api/client";
import type {
  BillDetail,
  BillItem,
  ItemWriteResult,
} from "@/lib/api/types";
import { formatDate, formatPKR } from "@/lib/format";
import { StatusBadge } from "./status-badge";
import { btnDanger, btnPrimary, btnSecondary, card, cn, input } from "./ui";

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

function updateDetail(
  queryClient: QueryClient,
  id: string,
  result: ItemWriteResult,
  removedId?: string
) {
  const item = result.item;
  queryClient.setQueryData<BillDetail>(["bill", id], (old) => {
    if (!old) return old;
    let items = old.items;
    if (item) {
      const exists = items.some((it) => it.id === item.id);
      items = exists
        ? items.map((it) => (it.id === item.id ? item : it))
        : [...items, item];
    } else if (removedId) {
      items = items.filter((it) => it.id !== removedId);
    }
    return { ...old, items, gross_amount: result.bill.gross_amount };
  });
  queryClient.invalidateQueries({ queryKey: ["bills"] });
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
  onChanged: (result: ItemWriteResult, removedId?: string) => void;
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
      setError(err instanceof ApiError ? err.message : "Save failed");
    }
  }

  async function onDelete() {
    if (!window.confirm(`Delete "${item.item_name}"?`)) return;
    setError(null);
    try {
      await remove.mutateAsync();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Delete failed");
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
          <input
            className={input}
            value={unit}
            disabled={!editable}
            onChange={(e) => setUnit(e.target.value)}
            onBlur={save}
          />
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
              Delete
            </button>
          )}
        </td>
      </tr>
      {(error || dirty) && (
        <tr>
          <td colSpan={6} className="px-2 pb-1 text-xs">
            {error && <span className="text-red-600">{error}</span>}
            {!error && dirty && (
              <span className="text-amber-600">Unsaved changes</span>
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
  onAdded: (result: ItemWriteResult) => void;
}) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("");
  const [rate, setRate] = useState("");
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: () =>
      addItem(billId, {
        item_name: name.trim(),
        quantity: quantity.trim(),
        unit: unit.trim() || null,
        rate: rate.trim(),
      }),
    onSuccess: (result) => {
      onAdded(result);
      setName("");
      setQuantity("");
      setUnit("");
      setRate("");
      setError(null);
      nameRef.current?.focus();
    },
  });

  async function submit() {
    if (!name.trim() || !quantity.trim() || !rate.trim()) {
      setError("Item, quantity and rate are required");
      return;
    }
    setError(null);
    try {
      await create.mutateAsync();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not add item");
    }
  }

  return (
    <>
      <tr className="bg-zinc-50/60 dark:bg-zinc-950/40">
        <td className="px-2 py-2">
          <input
            ref={nameRef}
            className={input}
            placeholder="Item name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submit();
            }
          }}
        />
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
        <input
          className={input}
          placeholder="unit"
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
        />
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
      <td className="px-2 py-2 text-right text-xs text-zinc-400">auto</td>
      <td className="px-2 py-2 text-right">
        <button
          type="button"
          className={btnSecondary}
          disabled={create.isPending}
          onClick={submit}
        >
          {create.isPending ? "Adding..." : "Add row"}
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

export function BillDetailView() {
  const params = useParams();
  const rawId = params?.id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  const queryClient = useQueryClient();

  const { data: bill, isPending, isError } = useQuery({
    queryKey: ["bill", id],
    queryFn: () => getBill(id as string),
    enabled: Boolean(id),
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

  if (!id) {
    return <div className="text-sm text-red-600">Invalid bill id.</div>;
  }

  if (isPending) {
    return <div className="text-sm text-zinc-500">Loading bill...</div>;
  }

  if (isError || !bill) {
    return <div className="text-sm text-red-600">Could not load this bill.</div>;
  }

  const editable = bill.status === "draft";

  return (
    <div className="space-y-4">
      <section className={card}>
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="font-mono text-xl font-semibold">{bill.bill_no}</h1>
              <StatusBadge status={bill.status} />
            </div>
            <div className="mt-2 text-sm">
              <span className="font-medium">{bill.trader.name}</span>
              <span className="ml-2 text-zinc-500">
                {bill.trader.trader_code}
                {bill.trader.phone ? ` · ${bill.trader.phone}` : ""}
              </span>
            </div>
            {bill.notes && (
              <p className="mt-1 text-sm text-zinc-500">{bill.notes}</p>
            )}
          </div>
          <div className="text-sm sm:text-right">
            <div className="text-xs uppercase tracking-wide text-zinc-500">
              Bill date
            </div>
            <div className="font-medium">{formatDate(bill.bill_date)}</div>
            {!editable && (
              <div className="mt-2 text-xs text-amber-600">
                This bill is read-only.
              </div>
            )}
          </div>
        </div>
      </section>

      <section className={card}>
        <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <h2 className="text-sm font-semibold">Bill details</h2>
          <span className="text-xs text-zinc-500">
            {bill.items.length} item{bill.items.length === 1 ? "" : "s"}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                <th className="px-2 py-2 font-medium">Item</th>
                <th className="w-28 px-2 py-2 text-right font-medium">Quantity</th>
                <th className="w-24 px-2 py-2 font-medium">Unit</th>
                <th className="w-32 px-2 py-2 text-right font-medium">Rate</th>
                <th className="w-36 px-2 py-2 text-right font-medium">Amount</th>
                <th className="w-24 px-2 py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {bill.items.length === 0 && !editable && (
                <tr>
                  <td colSpan={6} className="px-2 py-6 text-zinc-500">
                    No items on this bill.
                  </td>
                </tr>
              )}
              {bill.items.map((item) => (
                <ItemRow
                  key={`${item.id}:${item.updated_at}`}
                  billId={bill.id}
                  item={item}
                  editable={editable}
                  onChanged={(result, removedId) =>
                    updateDetail(queryClient, bill.id, result, removedId)
                  }
                />
              ))}
              {editable && (
                <NewItemRow
                  billId={bill.id}
                  onAdded={(result) =>
                    updateDetail(queryClient, bill.id, result)
                  }
                />
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="sticky bottom-0 z-10 -mx-4 border-t border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-xs uppercase tracking-wide text-zinc-500">
              Gross amount
            </div>
            <div className="text-3xl font-semibold tabular-nums">
              {formatPKR(bill.gross_amount)}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={btnSecondary}
              disabled={!editable || recalc.isPending}
              onClick={() => recalc.mutate()}
            >
              {recalc.isPending ? "Recalculating..." : "Recalculate"}
            </button>
            <button
              type="button"
              className={btnPrimary}
              disabled
              title="Coming in next step"
            >
              Continue to Expenses &amp; Deductions
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
