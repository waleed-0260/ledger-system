"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getInayatReport } from "@/lib/api/bills";
import { formatPKR } from "@/lib/format";
import { card, input, label } from "./ui";

export function InayatReportView() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [traderId, setTraderId] = useState("");
  const [includeCancelled, setIncludeCancelled] = useState(false);

  const { data, isPending, isError } = useQuery({
    queryKey: ["inayat-report", from, to, traderId, includeCancelled],
    queryFn: () =>
      getInayatReport({
        from: from || undefined,
        to: to || undefined,
        trader_id: traderId || undefined,
        include_cancelled: String(includeCancelled),
      }),
  });

  return (
    <div className="space-y-4">
      <section className={card}>
        <div className="flex flex-wrap items-end gap-3 p-4">
          <div>
            <label className={label} htmlFor="inayat-from">From</label>
            <input id="inayat-from" className={input} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <label className={label} htmlFor="inayat-to">To</label>
            <input id="inayat-to" className={input} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div>
            <label className={label} htmlFor="inayat-trader">Trader ID</label>
            <input id="inayat-trader" className={input} value={traderId} onChange={(e) => setTraderId(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input type="checkbox" checked={includeCancelled} onChange={(e) => setIncludeCancelled(e.target.checked)} />
            Include cancelled
          </label>
          <a
            className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium dark:border-zinc-700"
            href={`/api/bills/reports/inayat-sale?format=csv&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&trader_id=${encodeURIComponent(traderId)}&include_cancelled=${includeCancelled}`}
          >
            CSV export
          </a>
        </div>
      </section>

      {isPending && <p className="text-sm text-zinc-500">Loading report...</p>}
      {isError && <p className="text-sm text-red-600">Could not load report.</p>}
      {data && (
        <>
          <section className={card}>
            <div className="grid gap-4 p-4 sm:grid-cols-4">
              <div><div className="text-xs text-zinc-500">Actual sales</div><div className="font-semibold">{formatPKR(data.summary.actual_total)}</div></div>
              <div><div className="text-xs text-zinc-500">Inayat Sale</div><div className="font-semibold">{formatPKR(data.summary.inayat_total)}</div></div>
              <div><div className="text-xs text-zinc-500">Sales shown</div><div className="font-semibold">{formatPKR(data.summary.displayed_total)}</div></div>
              <div><div className="text-xs text-zinc-500">Bills</div><div className="font-semibold">{data.summary.bill_count}</div></div>
            </div>
          </section>

          <section className={card}>
            <div className="border-b border-zinc-200 px-4 py-3 font-semibold dark:border-zinc-800">Trader-wise</div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b text-xs uppercase text-zinc-500"><th className="p-2 text-left">Trader</th><th className="p-2 text-right">Actual</th><th className="p-2 text-right">Inayat</th><th className="p-2 text-right">Shown</th><th className="p-2 text-right">Bills</th></tr></thead>
                <tbody>{data.traders.map((row) => <tr key={row.trader_id} className="border-b dark:border-zinc-800"><td className="p-2"><Link className="font-medium hover:underline" href={`/traders/${row.trader_id}/ledger`}>{row.trader_name}{row.trader_marka ? ` (${row.trader_marka})` : ""}</Link></td><td className="p-2 text-right">{formatPKR(row.actual_total)}</td><td className="p-2 text-right">{formatPKR(row.inayat_total)}</td><td className="p-2 text-right">{formatPKR(row.displayed_total)}</td><td className="p-2 text-right">{row.bill_count}</td></tr>)}</tbody>
              </table>
            </div>
          </section>

          <section className={card}>
            <div className="border-b border-zinc-200 px-4 py-3 font-semibold dark:border-zinc-800">Bill-wise</div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b text-xs uppercase text-zinc-500"><th className="p-2 text-left">Bill</th><th className="p-2 text-left">Date</th><th className="p-2 text-left">Trader</th><th className="p-2 text-right">Actual</th><th className="p-2 text-right">Inayat</th><th className="p-2 text-right">Shown</th></tr></thead>
                <tbody>{data.bills.map((row) => <tr key={row.bill_id} className="border-b dark:border-zinc-800"><td className="p-2"><Link className="font-medium hover:underline" href={`/bills/${row.bill_id}`}>{row.bill_no}</Link></td><td className="p-2">{row.bill_date}</td><td className="p-2">{row.trader_name}{row.trader_marka ? ` (${row.trader_marka})` : ""}</td><td className="p-2 text-right">{formatPKR(row.actual_total)}</td><td className="p-2 text-right">{formatPKR(row.inayat_total)}</td><td className="p-2 text-right">{formatPKR(row.displayed_total)}</td></tr>)}</tbody>
              </table>
            </div>
          </section>

          <section className={card}>
            <div className="border-b border-zinc-200 px-4 py-3 font-semibold dark:border-zinc-800">Date-wise</div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b text-xs uppercase text-zinc-500"><th className="p-2 text-left">Date</th><th className="p-2 text-right">Actual</th><th className="p-2 text-right">Inayat</th><th className="p-2 text-right">Shown</th><th className="p-2 text-right">Bills</th></tr></thead>
                <tbody>{data.dates.map((row) => <tr key={row.bill_date} className="border-b dark:border-zinc-800"><td className="p-2">{row.bill_date}</td><td className="p-2 text-right">{formatPKR(row.actual_total)}</td><td className="p-2 text-right">{formatPKR(row.inayat_total)}</td><td className="p-2 text-right">{formatPKR(row.displayed_total)}</td><td className="p-2 text-right">{row.bill_count}</td></tr>)}</tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
