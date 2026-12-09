"use client";

import { useRef, useState } from "react";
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
  recalculate,
  updateBill,
  updateDeduction,
  updateItem,
  voidBill,
  type UpdateDeductionInput,
  type UpdateItemInput,
} from "@/lib/api/bills";
import { listDeductionTypes } from "@/lib/api/deductions";
import { ApiError } from "@/lib/api/client";
import type {
  BillDetail,
  BillDeduction,
  BillDirection,
  BillItem,
  BillWriteResult,
  CalcMethod,
  DeductionType,
  PostingPreview,
} from "@/lib/api/types";
import { formatDate, formatPKR } from "@/lib/format";
import { StatusBadge } from "./status-badge";
import { Modal } from "./modal";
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

function directionLabel(direction: BillDirection): string {
  return direction === "payable_to_trader"
    ? "We owe trader (payable)"
    : "Trader owes us (receivable)";
}

function shortDirection(direction: BillDirection): string {
  return direction === "payable_to_trader" ? "Payable" : "Receivable";
}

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
      deductions: result.deductions,
    };
  });
  queryClient.invalidateQueries({ queryKey: ["bills"] });
}

function BillSummary({ bill }: { bill: BillDetail }) {
  const negative = bill.net_amount.startsWith("-");
  const message = negative
    ? "Deductions exceed gross amount"
    : bill.direction === "payable_to_trader"
      ? `You will owe ${bill.trader.name} ${formatPKR(bill.net_amount)}`
      : `${bill.trader.name} will owe you ${formatPKR(bill.net_amount)}`;

  return (
    <div className="space-y-1.5 text-sm">
      <div className="flex justify-between">
        <span className="text-zinc-500">Gross amount</span>
        <span className="tabular-nums">{formatPKR(bill.gross_amount)}</span>
      </div>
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
        <span className="text-zinc-500">Total deductions</span>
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
          Net amount
        </span>
        <span className="text-2xl tabular-nums">
          {formatPKR(bill.net_amount)}
        </span>
      </div>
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
  onAdded: (result: BillWriteResult) => void;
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
      setError(err instanceof ApiError ? err.message : "Save failed");
    }
  }

  async function onDelete() {
    if (!window.confirm(`Remove "${deduction.type_name}"?`)) return;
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
            <option value="fixed">Fixed</option>
            <option value="percent">%</option>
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
            placeholder="Note"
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
      setError("Choose a type and enter a value");
      return;
    }
    setError(null);
    try {
      await create.mutateAsync();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not add deduction");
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
            <option value="">Select type...</option>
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
            <option value="fixed">Fixed</option>
            <option value="percent">%</option>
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
        <td className="px-2 py-2 text-right text-xs text-zinc-400">auto</td>
        <td className="px-2 py-2">
          <input
            className={input}
            placeholder="Note"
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

function AccountingTab({ bill }: { bill: BillDetail }) {
  const entry = bill.journal_entry;
  if (!entry) {
    return (
      <p className="text-sm text-zinc-500">No journal entry has been posted.</p>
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
              <th className="px-2 py-2 font-medium">Account</th>
              <th className="px-2 py-2 font-medium">Note</th>
              <th className="px-2 py-2 text-right font-medium">Debit</th>
              <th className="px-2 py-2 text-right font-medium">Credit</th>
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
    return <p className="text-sm text-zinc-500">Loading history...</p>;
  }
  if (isError || !data) {
    return <p className="text-sm text-red-600">Could not load history.</p>;
  }
  if (data.length === 0) {
    return <p className="text-sm text-zinc-500">No history yet.</p>;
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
              <div className={label}>Before</div>
              <pre className="max-h-48 overflow-auto rounded bg-zinc-50 p-2 text-xs dark:bg-zinc-950">
                {row.old_data ? JSON.stringify(row.old_data, null, 2) : "-"}
              </pre>
            </div>
            <div>
              <div className={label}>After</div>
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

export function BillDetailView({ billId }: { billId: string }) {
  const id = billId;
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<"accounting" | "history">("accounting");
  const [directionError, setDirectionError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [preview, setPreview] = useState<PostingPreview | null>(null);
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
        err instanceof ApiError ? err.message : "Could not change direction"
      );
    },
  });

  const confirm = useMutation({
    mutationFn: () => confirmBill(id as string),
    onSuccess: () => {
      setConfirmOpen(false);
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ["bill", id] });
      queryClient.invalidateQueries({ queryKey: ["bills"] });
      setTab("accounting");
    },
    onError: (err) => {
      setActionError(err instanceof ApiError ? err.message : "Confirm failed");
    },
  });

  const voidMutation = useMutation({
    mutationFn: () => voidBill(id as string, voidReason.trim()),
    onSuccess: () => {
      setVoidOpen(false);
      setVoidReason("");
      setVoidError(null);
      queryClient.invalidateQueries({ queryKey: ["bill", id] });
      queryClient.invalidateQueries({ queryKey: ["bills"] });
    },
    onError: (err) => {
      setVoidError(err instanceof ApiError ? err.message : "Void failed");
    },
  });

  async function openConfirm() {
    setActionError(null);
    setPreview(null);
    setConfirmOpen(true);
    setPreviewLoading(true);
    try {
      const updated = await recalculate(id as string);
      queryClient.setQueryData<BillDetail>(["bill", id], (old) =>
        old ? { ...old, ...updated } : old
      );
      const result = await getPostingPreview(id as string);
      setPreview(result);
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : "Could not load posting preview"
      );
    } finally {
      setPreviewLoading(false);
    }
  }

  if (!id) {
    return <div className="text-sm text-red-600">Invalid bill id.</div>;
  }

  if (isPending) {
    return <div className="text-sm text-zinc-500">Loading bill...</div>;
  }

  if (isError || !bill) {
    return <div className="text-sm text-red-600">Could not load this bill.</div>;
  }

  const onItemChanged = (result: BillWriteResult, removedId?: string) =>
    applyWriteResult(queryClient, bill.id, result, removedId);

  return (
    <div className="space-y-4">
      <section className={card}>
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-mono text-xl font-semibold">{bill.bill_no}</h1>
              <StatusBadge status={bill.status} />
              <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                {shortDirection(bill.direction)}
              </span>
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

            {editable && (
              <div className="mt-3">
                <div className={label}>Direction</div>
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
              Bill date
            </div>
            <div className="font-medium">{formatDate(bill.bill_date)}</div>
            {!editable && bill.status === "confirmed" && (
              <div className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">
                Confirmed {bill.confirmed_at ? formatDate(bill.confirmed_at) : ""}
              </div>
            )}
            {bill.status === "void" && (
              <div className="mt-2 max-w-xs text-xs text-red-700 dark:text-red-400">
                Voided {bill.voided_at ? formatDate(bill.voided_at) : ""}
                {bill.void_reason ? ` · ${bill.void_reason}` : ""}
              </div>
            )}
            {bill.status === "cancelled" && (
              <div className="mt-2 text-xs text-zinc-500">Bill cancelled</div>
            )}
          </div>
        </div>
      </section>

      <section className={card}>
        <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <h2 className="text-sm font-semibold">Bill items</h2>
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

      <section className={card}>
        <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <h2 className="text-sm font-semibold">Expenses and deductions</h2>
          <span className="text-xs text-zinc-500">
            {bill.deductions.length} deduction
            {bill.deductions.length === 1 ? "" : "s"}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                <th className="px-2 py-2 font-medium">Type</th>
                <th className="w-28 px-2 py-2 font-medium">Method</th>
                <th className="w-32 px-2 py-2 text-right font-medium">Value</th>
                <th className="w-36 px-2 py-2 text-right font-medium">Amount</th>
                <th className="px-2 py-2 font-medium">Note</th>
                <th className="w-24 px-2 py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {bill.deductions.length === 0 && !editable && (
                <tr>
                  <td colSpan={6} className="px-2 py-6 text-zinc-500">
                    No deductions on this bill.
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

      {editable ? (
        <div className="sticky bottom-0 z-10 -mx-4 border-t border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 flex-1">
              <BillSummary bill={bill} />
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                className={btnSecondary}
                disabled={recalc.isPending}
                onClick={() => recalc.mutate()}
              >
                {recalc.isPending ? "Recalculating..." : "Recalculate"}
              </button>
              <button type="button" className={btnPrimary} onClick={openConfirm}>
                Save and Confirm Bill
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <section className={`${card} p-5`}>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex-1">
                <BillSummary bill={bill} />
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
                  Void Bill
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
                Accounting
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
                History
              </button>
            </div>
            <div className="p-4">
              {tab === "accounting" ? (
                <AccountingTab bill={bill} />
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
              <h2 className="text-base font-semibold">Confirm bill</h2>
            </div>
            <div className="max-h-[70vh] space-y-4 overflow-y-auto p-5">
              <BillSummary bill={bill} />

              <div>
                <div className={label}>Posting preview</div>
                {previewLoading && (
                  <p className="text-sm text-zinc-500">Loading preview...</p>
                )}
                {!previewLoading && preview && (
                  <div className="overflow-x-auto rounded border border-zinc-200 dark:border-zinc-800">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                          <th className="px-2 py-2 font-medium">Account</th>
                          <th className="px-2 py-2 text-right font-medium">Debit</th>
                          <th className="px-2 py-2 text-right font-medium">Credit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                        {preview.lines.map((line, index) => (
                          <tr key={`${line.account_id}-${index}`}>
                            <td className="px-2 py-2">
                              <span className="font-mono text-xs text-zinc-500">
                                {line.account_code}
                              </span>{" "}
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
                  <p className="text-sm text-zinc-500">No preview available.</p>
                )}
              </div>

              <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
                This cannot be edited after confirming. Mistakes are corrected by
                voiding.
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
                Cancel
              </button>
              <button
                type="button"
                className={btnPrimary}
                disabled={confirm.isPending || previewLoading || !preview}
                onClick={() => confirm.mutate()}
              >
                {confirm.isPending ? "Confirming..." : "Confirm Bill"}
              </button>
            </div>
          </div>
        </div>
      )}

      {voidOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4">
          <div className={`${card} mt-10 w-full max-w-lg`}>
            <div className="border-b border-zinc-200 px-5 py-3 dark:border-zinc-800">
              <h2 className="text-base font-semibold">Void bill</h2>
            </div>
            <div className="space-y-3 p-5">
              <p className="text-sm text-zinc-600 dark:text-zinc-300">
                Voiding posts a reversal entry. This cannot be undone.
              </p>
              <div>
                <label className={label} htmlFor="void-reason">
                  Reason (required, min 5 characters)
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
                Cancel
              </button>
              <button
                type="button"
                className={btnDanger}
                disabled={
                  voidMutation.isPending || voidReason.trim().length < 5
                }
                onClick={() => voidMutation.mutate()}
              >
                {voidMutation.isPending ? "Voiding..." : "Void Bill"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
