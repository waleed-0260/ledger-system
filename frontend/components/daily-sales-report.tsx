"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ReportShell } from "@/components/report-shell";
import { getDailySalesReport } from "@/lib/api/reports";
import type { DailySalesReportResponse } from "@/lib/api/types";
import { businessToday, type ReportRange } from "@/lib/report-dates";
import { reportLabels } from "@/lib/i18n/reports";
import { displayDecimal, formatDate, formatPKR } from "@/lib/format";

const labels = process.env.NEXT_PUBLIC_LABEL_MODE === "en" ? reportLabels.en : reportLabels.ur;

function TotalsBar({ data }: { data: DailySalesReportResponse }) {
  const values = [
    { label: labels.totalSales, value: formatPKR(data.totals.total_sales), color: "bg-[#11354a] text-white" },
    { label: labels.cash, value: formatPKR(data.totals.cash_sales), color: "bg-surface text-emerald-800 dark:text-emerald-300" },
    { label: labels.credit, value: formatPKR(data.totals.credit_sales), color: "bg-surface text-amber-800 dark:text-amber-300" },
    { label: labels.nags, value: displayDecimal(data.totals.total_nags), color: "bg-surface text-foreground" },
  ];
  return (
    <dl className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
      {values.map((item, index) => (
        <div key={item.label} className={item.color + " min-w-0 rounded-xl border p-3 shadow-sm sm:p-4"}>
          <dt className={index ? "text-xs font-medium text-text-secondary" : "text-xs font-medium text-emerald-100"}>{item.label}</dt>
          <dd className="mt-1 break-words text-base font-bold tracking-tight tabular-nums sm:text-xl">
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function VehicleBill({ bill }: { bill: Extract<DailySalesReportResponse["rows"][number]["bills"][number], { type: "vehicle" }> }) {
  return (
    <details className="daily-sales-bill group break-words border-b border-zinc-200 last:border-b-0 dark:border-zinc-800">
      <summary className="grid cursor-pointer list-none grid-cols-2 items-center gap-3 px-4 py-3 text-sm hover:bg-surface-muted xl:grid-cols-[1.6fr_.55fr_1fr_1fr_1fr] xl:[&>div]:text-right">
        <div className="col-span-2 text-left! xl:col-span-1">
          <div className="flex items-center gap-2 font-semibold">
            <svg aria-hidden="true" className="size-4 text-emerald-600 transition-transform group-open:rotate-90" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2"><path d="m7 4 6 6-6 6"/></svg>
            {bill.vehicle_number}
          </div>
          <div className="text-xs text-text-secondary">
            {bill.bill_no} · {bill.trader_name}
            {bill.marka ? ` · ${bill.marka}` : ""}
          </div>
        </div>
        <div>
          <div className="text-xs text-text-secondary">{labels.nags}</div>
          <div className="tabular-nums">{displayDecimal(bill.total_nags)}</div>
        </div>
        <div>
          <div className="text-xs text-text-secondary">{labels.cash}</div>
          <div className="tabular-nums">{formatPKR(bill.cash_sales)}</div>
        </div>
        <div>
          <div className="text-xs text-text-secondary">{labels.credit}</div>
          <div className="tabular-nums">{formatPKR(bill.credit_sales)}</div>
        </div>
        <div>
          <div className="text-xs text-text-secondary">{labels.gross}</div>
          <div className="font-semibold tabular-nums">{formatPKR(bill.gross)}</div>
        </div>
      </summary>
      <div className="space-y-3 px-3 pb-3">
        {bill.purchaser_groups.map((group) => (
          <section
            key={`${bill.bill_id}:${group.payment_type}:${group.purchaser_id ?? "naqad"}`}
            className="overflow-hidden rounded-md border border-zinc-200 dark:border-zinc-800"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 bg-zinc-50 px-3 py-2 text-sm dark:bg-zinc-800/60">
              <h3 className="font-semibold">
                {group.purchaser_name}
                <span className="ml-2 font-normal text-text-secondary">
                  {group.payment_type === "cash" ? labels.cash : labels.credit}
                </span>
              </h3>
              <span className="tabular-nums">
                {displayDecimal(group.nags)} {labels.nags} · {formatPKR(group.amount)}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead>
                  <tr className="border-b border-zinc-200 text-left text-xs text-text-secondary dark:border-zinc-800">
                    <th className="px-3 py-2">{labels.product}</th>
                    <th className="px-3 py-2 text-right">{labels.nags}</th>
                    <th className="px-3 py-2 text-right">{labels.rate}</th>
                    <th className="px-3 py-2 text-right">{labels.amount}</th>
                    <th className="px-3 py-2">{labels.paymentType}</th>
                  </tr>
                </thead>
                <tbody>
                  {group.lines.map((line) => (
                    <tr
                      key={line.id}
                      className="border-b border-zinc-100 last:border-b-0 dark:border-zinc-800"
                    >
                      <td className="px-3 py-2" data-print-verbatim>{line.product_name}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {displayDecimal(line.nags)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatPKR(line.rate)}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatPKR(line.amount)}
                      </td>
                      <td className="px-3 py-2">
                        {line.payment_type === "cash" ? labels.cash : labels.credit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
    </details>
  );
}

function LegacyBill({
  bill,
}: {
  bill: Extract<DailySalesReportResponse["rows"][number]["bills"][number], { type: "unclassified" }>;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 border-b border-zinc-200 px-4 py-3 text-sm last:border-b-0 lg:grid-cols-4 dark:border-zinc-800">
      <div>
        <div className="font-semibold">{labels.unclassified}</div>
        <div className="text-xs text-text-secondary">
          {bill.bill_no} · {bill.trader_name}
        </div>
      </div>
      <div>
        <div className="text-xs text-text-secondary">{labels.nags}</div>
        <div className="tabular-nums">{displayDecimal(bill.total_nags)}</div>
      </div>
      <div>
        <div className="text-xs text-text-secondary">{labels.amount}</div>
        <div className="tabular-nums">{formatPKR(bill.amount)}</div>
      </div>
      <div className="text-xs text-text-secondary">
        {labels.paymentType}: {labels.unclassified}
      </div>
    </div>
  );
}

function SummaryTable({
  data,
  summaryType,
}: {
  data: DailySalesReportResponse;
  summaryType: "purchaser" | "product";
}) {
  const purchaserSummary = summaryType === "purchaser";
  const rows = purchaserSummary
    ? data.summaries.by_purchaser.map((row) => ({
        id: `${row.payment_type}:${row.purchaser_id ?? "unclassified"}`,
        name: row.purchaser_name,
        nags: row.nags,
        amount: row.amount,
        type: row.payment_type,
      }))
    : data.summaries.by_product.map((row) => ({
        id: row.product_id ?? row.product_name,
        name: row.product_name,
        nags: row.nags,
        amount: row.amount,
        type: "",
      }));

  return (
    <section className="overflow-x-auto rounded-lg border border-zinc-200 bg-surface shadow-sm">
      <h2 className="border-b border-zinc-200 px-3 py-2 font-semibold dark:border-zinc-800">
        {purchaserSummary ? labels.purchaserSummary : labels.productSummary}
      </h2>
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="border-b border-zinc-200 text-left text-xs text-text-secondary dark:border-zinc-800">
            <th className="px-3 py-2">
              {purchaserSummary ? labels.purchaser : labels.product}
            </th>
            {purchaserSummary && <th className="px-3 py-2">{labels.paymentType}</th>}
            <th className="px-3 py-2 text-right">{labels.nags}</th>
            <th className="px-3 py-2 text-right">{labels.amount}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.id}
              className="border-b border-zinc-100 last:border-b-0 dark:border-zinc-800"
            >
              <td className="px-3 py-2" data-print-verbatim>{row.name}</td>
              {purchaserSummary && <td className="px-3 py-2">
                {row.type === "cash"
                  ? labels.cash
                  : row.type === "credit"
                    ? labels.credit
                    : row.type === "unclassified"
                      ? labels.unclassified
                      : "-"}
              </td>}
              <td className="px-3 py-2 text-right tabular-nums">{displayDecimal(row.nags)}</td>
              <td className="px-3 py-2 text-right tabular-nums">
                {formatPKR(row.amount)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function DailySalesContent({ data }: { data: DailySalesReportResponse }) {
  const [showPurchaserSummary, setShowPurchaserSummary] = useState(false);
  const [showProductSummary, setShowProductSummary] = useState(false);

  return (
    <div className="space-y-4">
      <TotalsBar data={data} />
      {data.rows.some(day => day.bills.some(bill => bill.type === "unclassified")) && (
      <p className="report-print-hide text-xs text-text-secondary">
        {labels.legacyTotalsNote}
      </p>)}
      {data.rows.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{labels.bills} ({data.totals.bill_count})</h2>
      <div className="report-print-hide flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={showPurchaserSummary}
          className="app-button rounded-xl border bg-surface px-3 py-2 text-sm font-semibold hover:bg-surface-muted aria-pressed:border-emerald-600 aria-pressed:bg-primary-green-soft"
          onClick={() => setShowPurchaserSummary((visible) => !visible)}
        >
          {labels.purchaserSummary}
        </button>
        <button
          type="button"
          aria-pressed={showProductSummary}
          className="app-button rounded-xl border bg-surface px-3 py-2 text-sm font-semibold hover:bg-surface-muted aria-pressed:border-emerald-600 aria-pressed:bg-primary-green-soft"
          onClick={() => setShowProductSummary((visible) => !visible)}
        >
          {labels.productSummary}
        </button>
      </div></div>}
      {showPurchaserSummary && (
        <SummaryTable data={data} summaryType="purchaser" />
      )}
      {showProductSummary && <SummaryTable data={data} summaryType="product" />}

      {data.rows.length === 0 && (
        <p className="rounded-xl border border-dashed bg-surface px-4 py-10 text-center text-sm font-medium text-text-secondary">
          {labels.noBillsInRange}
        </p>
      )}
      {data.rows.map((day) => (
        <section
          key={day.date}
          className="daily-sales-day overflow-hidden rounded-xl border bg-surface shadow-sm"
        >
          <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-surface-muted px-4 py-3">
            <div>
              <h2 className="font-semibold">{formatDate(day.date)}</h2>
              <p className="text-xs text-text-secondary">
                {day.totals.bill_count} {day.totals.bill_count === 1 ? labels.billNumber : labels.bills}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs font-medium tabular-nums xl:grid-cols-4">
              <span>{labels.nags}: {displayDecimal(day.totals.total_nags)}</span>
              <span>{labels.cash}: {formatPKR(day.totals.cash_sales)}</span>
              <span>{labels.credit}: {formatPKR(day.totals.credit_sales)}</span>
              <span>{labels.totalSales}: {formatPKR(day.totals.total_sales)}</span>
            </div>
          </header>
          {day.bills.map((bill) =>
            bill.type === "vehicle" ? (
              <VehicleBill key={bill.bill_id} bill={bill} />
            ) : (
              <LegacyBill key={bill.bill_id} bill={bill} />
            )
          )}
        </section>
      ))}

    </div>
  );
}

export function DailySalesReportView() {
  const [range, setRange] = useState<ReportRange>(() => {
    const today = businessToday();
    return { from: today, to: today };
  });
  const query = useQuery({
    queryKey: ["daily-sales-report", range.from, range.to],
    queryFn: () => getDailySalesReport(range),
    enabled: !!range.from && !!range.to && range.from <= range.to,
  });

  return (
    <ReportShell
      title={labels.dailySalesTitle}
      description={labels.dailySalesDescription}
      from={range.from}
      to={range.to}
      onRangeChange={setRange}
      initialPreset="today"
      loading={query.isLoading}
      error={
        !range.from || !range.to ? "فروخت دیکھنے کے لیے دونوں تاریخیں منتخب کریں۔" : query.isError
          ? query.error instanceof Error
            ? query.error.message
            : labels.reportLoadError
          : null
      }
    >
      {query.data ? <DailySalesContent data={query.data} /> : null}
    </ReportShell>
  );
}
