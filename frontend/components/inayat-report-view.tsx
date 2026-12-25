"use client";

import { biText as screenText } from "@/lib/i18n/bi";
import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getInayatReport } from "@/lib/api/bills";
import { formatPKR } from "@/lib/format";
import { btnSecondary, card, input, label } from "./ui";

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
      <section className={card + " print:hidden"}>
        <div className="flex flex-wrap items-end gap-3 p-4">
          <div>
            <label className={label} htmlFor="inayat-from">{screenText("ledgerpage.from")}</label>
            <input id="inayat-from" className={input} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <label className={label} htmlFor="inayat-to">{screenText("ledgerpage.to")}</label>
            <input id="inayat-to" className={input} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div>
            <label className={label} htmlFor="inayat-trader">{screenText("trader.id")}</label>
            <input id="inayat-trader" className={input} value={traderId} onChange={(e) => setTraderId(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input type="checkbox" checked={includeCancelled} onChange={(e) => setIncludeCancelled(e.target.checked)} />
            {screenText("screen.includeCancelled")}
          </label>
          <a
            className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium dark:border-zinc-700"
            href={`/api/bills/reports/inayat-sale?format=csv&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&trader_id=${encodeURIComponent(traderId)}&include_cancelled=${includeCancelled}`}
          >
            {screenText("screen.csvExport")}
          </a>
          <button type="button" className={btnSecondary} disabled={!data || isError}
            onClick={() => window.print()}>
            {screenText("report.print")}
          </button>
        </div>
      </section>

      {isPending && <p className="text-sm text-zinc-500">{screenText("screen.loadingReport")}</p>}
      {isError && <p className="text-sm text-red-600">{screenText("screen.couldNotLoadReport")}</p>}
      {data && (
        <>
          <header dir="rtl" className="hidden break-inside-avoid space-y-2 print:block">
            <h1 className="text-xl font-bold">عنایت سیل رپورٹ</h1>
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              <span>از تاریخ <bdi>{from || "آغاز"}</bdi></span>
              <span>تا تاریخ <bdi>{to || "آخری دستیاب تاریخ"}</bdi></span>
              <span>بیوپاری نمبر <bdi>{traderId || "تمام"}</bdi></span>
              <span>منسوخ بل {includeCancelled ? "شامل ہیں" : "شامل نہیں"}</span>
            </div>
          </header>
          <section className={card}>
            <div className="grid gap-4 p-4 sm:grid-cols-4 print:break-inside-avoid print:grid-cols-4">
              <div><div className="text-xs text-zinc-500">{screenText("screen.actualSales")}</div><div className="font-semibold">{formatPKR(data.summary.actual_total)}</div></div>
              <div><div className="text-xs text-zinc-500">{screenText("field.inayatSale")}</div><div className="font-semibold">{formatPKR(data.summary.inayat_total)}</div></div>
              <div><div className="text-xs text-zinc-500">{screenText("screen.salesShown")}</div><div className="font-semibold">{formatPKR(data.summary.displayed_total)}</div></div>
              <div><div className="text-xs text-zinc-500">بل</div><div className="font-semibold">{data.summary.bill_count}</div></div>
            </div>
          </section>

          <section className={card}>
            <div className="break-after-avoid border-b border-zinc-200 px-4 py-3 font-semibold dark:border-zinc-800">{screenText("screen.traderWise")}</div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b text-xs uppercase text-zinc-500"><th className="p-2 text-left">{screenText("billpage.trader")}</th><th className="p-2 text-right">{screenText("screen.actual")}</th><th className="p-2 text-right">{screenText("screen.inayat")}</th><th className="p-2 text-right">{screenText("screen.shown")}</th><th className="p-2 text-right">بل</th></tr></thead>
                <tbody>{data.traders.map((row) => <tr key={row.trader_id} className="border-b dark:border-zinc-800"><td data-print-verbatim className="p-2"><Link className="font-medium hover:underline" href={`/traders/${row.trader_id}/ledger`}>{row.trader_name}{row.trader_marka ? ` (${row.trader_marka})` : ""}</Link></td><td className="p-2 text-right">{formatPKR(row.actual_total)}</td><td className="p-2 text-right">{formatPKR(row.inayat_total)}</td><td className="p-2 text-right">{formatPKR(row.displayed_total)}</td><td className="p-2 text-right">{row.bill_count}</td></tr>)}</tbody>
              </table>
            </div>
          </section>

          <section className={card}>
            <div className="break-after-avoid border-b border-zinc-200 px-4 py-3 font-semibold dark:border-zinc-800">{screenText("screen.billWise")}</div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b text-xs uppercase text-zinc-500"><th className="p-2 text-left">{screenText("billpage.title")}</th><th className="p-2 text-left">{screenText("date.title")}</th><th className="p-2 text-left">{screenText("billpage.trader")}</th><th className="p-2 text-right">{screenText("screen.actual")}</th><th className="p-2 text-right">{screenText("screen.inayat")}</th><th className="p-2 text-right">{screenText("screen.shown")}</th></tr></thead>
                <tbody>{data.bills.map((row) => <tr key={row.bill_id} className="border-b dark:border-zinc-800"><td data-print-verbatim className="p-2"><Link className="font-medium hover:underline" href={`/bills/${row.bill_id}`}>{row.bill_no}</Link></td><td className="p-2">{row.bill_date}</td><td data-print-verbatim className="p-2">{row.trader_name}{row.trader_marka ? ` (${row.trader_marka})` : ""}</td><td className="p-2 text-right">{formatPKR(row.actual_total)}</td><td className="p-2 text-right">{formatPKR(row.inayat_total)}</td><td className="p-2 text-right">{formatPKR(row.displayed_total)}</td></tr>)}</tbody>
              </table>
            </div>
          </section>

          <section className={card}>
            <div className="break-after-avoid border-b border-zinc-200 px-4 py-3 font-semibold dark:border-zinc-800">{screenText("screen.dateWise")}</div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b text-xs uppercase text-zinc-500"><th className="p-2 text-left">{screenText("date.title")}</th><th className="p-2 text-right">{screenText("screen.actual")}</th><th className="p-2 text-right">{screenText("screen.inayat")}</th><th className="p-2 text-right">{screenText("screen.shown")}</th><th className="p-2 text-right">بل</th></tr></thead>
                <tbody>{data.dates.map((row) => <tr key={row.bill_date} className="border-b dark:border-zinc-800"><td className="p-2">{row.bill_date}</td><td className="p-2 text-right">{formatPKR(row.actual_total)}</td><td className="p-2 text-right">{formatPKR(row.inayat_total)}</td><td className="p-2 text-right">{formatPKR(row.displayed_total)}</td><td className="p-2 text-right">{row.bill_count}</td></tr>)}</tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
