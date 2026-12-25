"use client";

import { biText as screenText } from "@/lib/i18n/bi";
import Link from "next/link";
import { useLocalDate } from "@/lib/use-local-date";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createStockAdjustment,
  getStockProductLedger,
} from "@/lib/api/stock";
import { ApiError } from "@/lib/api/client";
import { displayDecimal, formatDate } from "@/lib/format";
import { btnPrimary, btnSecondary, card, input } from "./ui";
import { FormField, PageHeader, Pill, TableMessage } from "./primitives";
import { Pagination } from "./pagination";

const PAGE_SIZE = 25;

export function StockProductLedgerView({ productId }: { productId: string }) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [entryDate, setEntryDate] = useLocalDate();
  const [direction, setDirection] = useState<"increase" | "decrease">("increase");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const ledger = useQuery({
    queryKey: ["stock-product-ledger", productId, page],
    queryFn: () => getStockProductLedger(productId, { page, limit: PAGE_SIZE }),
  });
  const adjustment = useMutation({
    mutationFn: createStockAdjustment,
    onSuccess: () => {
      setQuantity("");
      setReason("");
      setSubmitError(null);
      setPage(1);
      queryClient.invalidateQueries({ queryKey: ["stock-product-ledger", productId] });
      queryClient.invalidateQueries({ queryKey: ["stock-products"] });
    },
    onError: (error) => {
      setSubmitError(error instanceof ApiError ? error.message : "درستگی درج نہیں ہو سکی۔");
    },
  });
  const totalPages = Math.max(1, Math.ceil((ledger.data?.total ?? 0) / PAGE_SIZE));

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    adjustment.mutate({
      product_id: productId,
      entry_date: entryDate,
      direction,
      quantity: quantity.trim(),
      reason: reason.trim(),
    });
  }

  return (
    <div className="space-y-4" dir="ltr">
      <PageHeader
        title={ledger.data?.product.name_en ?? "مال کا کھاتہ"}
        description={ledger.data ? `${ledger.data.product.code} · ${displayDecimal(ledger.data.product.current_stock)} ${ledger.data.product.unit_code} دستیاب` : "مال کی آمد و اخراج دیکھیں اور درستگی درج کریں۔"}
        actions={<Link className={btnSecondary} href="/ledgers/stock">{screenText("screen.backToStock")}</Link>}
      />

      {ledger.isPending && <section className={`${card} p-4 text-sm text-zinc-500`}>{screenText("screen.loadingProductLedger")}</section>}
      {ledger.isError && <section className={`${card} p-4 text-sm text-red-600`}>{screenText("screen.couldNotLoadProductLedger")} {ledger.error.message}</section>}

      {ledger.data && (
        <section className={`${card} p-4`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">{screenText("screen.currentStock")}</h2>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{displayDecimal(ledger.data.product.current_stock)} {ledger.data.product.unit_code}</p>
            </div>
            <div className="text-sm">
              <p className="font-medium">{screenText("screen.traderBreakdown")}</p>
              {ledger.data.product.trader_breakdown.length > 0 ? (
                <ul className="mt-1 space-y-0.5 text-zinc-600 dark:text-zinc-300">
                  {ledger.data.product.trader_breakdown.map((allocation, index) => (
                    <li key={`${allocation.trader_id ?? "unallocated"}-${index}`}>{allocation.trader_name}: {displayDecimal(allocation.quantity)} {ledger.data.product.unit_code}</li>
                  ))}
                </ul>
              ) : <p className="mt-1 text-zinc-500">{screenText("screen.noTraderAllocation")}</p>}
              {Number(ledger.data.product.unallocated_stock) !== 0 && (
                <p className="mt-1 text-zinc-500">{screenText("screen.unallocated")} {displayDecimal(ledger.data.product.unallocated_stock)} {ledger.data.product.unit_code}</p>
              )}
            </div>
          </div>
        </section>
      )}

      <section className={`${card} p-4`}>
        <h2 className="text-sm font-semibold">{screenText("stock.adjustment")}</h2>
        <p className="mt-1 text-xs text-zinc-500">{screenText("screen.enterAReasonForEveryManualStockIncreaseOrDecrease")}</p>
        <form className="mt-3 space-y-3" onSubmit={submit}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <FormField label={screenText("screen.entryDate")}>
              <input className={input} type="date" required value={entryDate} onChange={(event) => setEntryDate(event.target.value)} />
            </FormField>
            <FormField label={screenText("billpage.direction")}>
              <select className={input} value={direction} onChange={(event) => setDirection(event.target.value as "increase" | "decrease")}>
                <option value="increase">{screenText("screen.increase")}</option>
                <option value="decrease">{screenText("screen.decrease")}</option>
              </select>
            </FormField>
            <FormField label={screenText("product.quantity")}>
              <input className={input} type="number" min="0.001" step="0.001" required value={quantity} onChange={(event) => setQuantity(event.target.value)} />
            </FormField>
            <FormField label={screenText("billpage.reason")}>
              <input className={input} required minLength={5} value={reason} onChange={(event) => setReason(event.target.value)} placeholder={screenText("screen.requiredReason")} />
            </FormField>
          </div>
          {submitError && <p className="text-sm text-red-600">{submitError}</p>}
          <button className={btnPrimary} type="submit" disabled={adjustment.isPending}>
            {adjustment.isPending ? "Posting..." : "درستگی درج کریں"}
          </button>
        </form>
      </section>

      <section className={`${card} p-4`}>
        <h2 className="mb-3 text-sm font-semibold">{screenText("screen.movementHistory")}</h2>
        {ledger.isError && <p className="mb-3 text-sm text-red-600">{screenText("screen.ledgerEntriesAreUnavailable")}</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-zinc-500">
                <th className="px-3 py-2">{screenText("date.title")}</th>
                <th className="px-3 py-2">{screenText("billpage.type")}</th>
                <th className="px-3 py-2">{screenText("screen.traderReceiving")}</th>
                <th className="px-3 py-2">{screenText("veh.title")}</th>
                <th className="px-3 py-2 text-right">{screenText("screen.in")}</th>
                <th className="px-3 py-2 text-right">{screenText("screen.out")}</th>
                <th className="px-3 py-2 text-right">{screenText("screen.returned")}</th>
                <th className="px-3 py-2 text-right">{screenText("screen.opening")}</th>
                <th className="px-3 py-2 text-right">{screenText("screen.closing")}</th>
                <th className="px-3 py-2">{screenText("screen.billNotes")}</th>
              </tr>
            </thead>
            <tbody>
              {ledger.isPending ? (
                <TableMessage colSpan={10}>{screenText("screen.loadingEntries")}</TableMessage>
              ) : ledger.isError ? (
                <TableMessage colSpan={10} tone="danger">{screenText("screen.unableToShowLedgerEntries")}</TableMessage>
              ) : ledger.data.rows.length === 0 ? (
                <TableMessage colSpan={10}>{screenText("screen.noStockMovementsYet")}</TableMessage>
              ) : ledger.data.rows.map((row) => (
                <tr key={row.id} className="border-b last:border-0">
                  <td className="px-3 py-2 whitespace-nowrap">{formatDate(row.entry_date)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span>{row.entry_type.replaceAll("_", " ")}</span>
                    {row.is_reversal && <Pill className="ml-1" tone="warning">{screenText("screen.reversal")}</Pill>}
                  </td>
                  <td className="px-3 py-2">
                    <div>{row.trader_name || "—"}</div>
                    {row.receiving_no && <div className="text-xs text-zinc-500">{row.receiving_no}</div>}
                  </td>
                  <td className="px-3 py-2">{row.vehicle_no || "—"}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{displayDecimal(row.stock_in)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{displayDecimal(row.stock_out)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{displayDecimal(row.returned)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{displayDecimal(row.opening_stock)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{displayDecimal(row.closing_stock)} {row.unit_code}</td>
                  <td className="px-3 py-2">
                    {row.bill_no ? <div>{row.bill_no}</div> : null}
                    {row.notes && <div className="max-w-56 whitespace-normal text-xs text-zinc-500">{row.notes}</div>}
                    {!row.bill_no && !row.notes && "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {ledger.data && (
          <Pagination page={page} totalPages={totalPages} total={ledger.data.total} onPageChange={setPage} />
        )}
      </section>
    </div>
  );
}
