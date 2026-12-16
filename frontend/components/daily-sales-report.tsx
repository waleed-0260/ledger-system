"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ReportShell } from "@/components/report-shell";
import { getDailySalesReport } from "@/lib/api/reports";
import type {
  DailySalesReportResponse,
  DailySalesSummaryCheck,
} from "@/lib/api/types";
import { businessToday, type ReportRange } from "@/lib/report-dates";
import { reportLabels } from "@/lib/i18n/reports";
import { formatDate, formatPKR } from "@/lib/format";

const labels = reportLabels.en;
const checkLabels: Record<string, string> = {
  "Sales line amounts equal bill gross": labels.checkSalesLines,
  "Cash plus credit equals total sales": labels.checkCashCredit,
  "Nags match stored bill totals": labels.checkNags,
  "No draft or void bill included": labels.checkConfirmedOnly,
};

function CheckStrip({ checks }: { checks: DailySalesSummaryCheck[] }) {
  const allPassed = checks.every((check) => check.ok);
  return (
    <section
      role={allPassed ? "status" : "alert"}
      aria-live="polite"
      className={`rounded-lg border p-3 ${
        allPassed
          ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"
          : "border-red-300 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-100"
      }`}
    >
      <h2 className="font-semibold">
        {allPassed ? labels.allChecksPassed : labels.checksFailed}
      </h2>
      <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
        {checks.map((check) => (
          <li key={check.name} className="flex items-start gap-2">
            <span className="font-semibold">
              {check.ok ? labels.passed : labels.failed}
            </span>
            <span>
              {checkLabels[check.name] ?? check.name}
              <span className="block text-xs">
                {labels.expected}: {check.expected} · {labels.actual}: {check.actual}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function TotalsBar({ data }: { data: DailySalesReportResponse }) {
  const values = [
    { label: labels.nags, value: data.totals.total_nags },
    { label: labels.cash, value: formatPKR(data.totals.cash_sales) },
    { label: labels.credit, value: formatPKR(data.totals.credit_sales) },
    { label: labels.totalSales, value: formatPKR(data.totals.total_sales) },
  ];
  return (
    <footer className="daily-sales-sticky-totals sticky bottom-0 z-10 rounded-t-lg border border-zinc-300 bg-white/95 p-3 shadow-lg backdrop-blur dark:border-zinc-700 dark:bg-zinc-900/95">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {values.map((item) => (
          <div key={item.label}>
            <dt className="text-xs text-zinc-500">{item.label}</dt>
            <dd className="font-semibold tabular-nums">{item.value}</dd>
          </div>
        ))}
      </dl>
    </footer>
  );
}

function VehicleBill({ bill }: { bill: Extract<DailySalesReportResponse["rows"][number]["bills"][number], { type: "vehicle" }> }) {
  return (
    <details className="daily-sales-bill border-b border-zinc-200 last:border-b-0 dark:border-zinc-800">
      <summary className="grid cursor-pointer list-none gap-2 px-3 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 sm:grid-cols-[minmax(12rem,2fr)_repeat(4,minmax(6rem,1fr))]">
        <div>
          <div className="font-semibold">{bill.vehicle_number}</div>
          <div className="text-xs text-zinc-500">
            {bill.bill_no} · {bill.trader_name}
            {bill.marka ? ` · ${bill.marka}` : ""}
          </div>
        </div>
        <div>
          <div className="text-xs text-zinc-500">{labels.nags}</div>
          <div className="tabular-nums">{bill.total_nags}</div>
        </div>
        <div>
          <div className="text-xs text-zinc-500">{labels.cash}</div>
          <div className="tabular-nums">{formatPKR(bill.cash_sales)}</div>
        </div>
        <div>
          <div className="text-xs text-zinc-500">{labels.credit}</div>
          <div className="tabular-nums">{formatPKR(bill.credit_sales)}</div>
        </div>
        <div>
          <div className="text-xs text-zinc-500">{labels.gross}</div>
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
                <span className="ml-2 font-normal text-zinc-500">
                  {group.payment_type === "cash" ? labels.cash : labels.credit}
                </span>
              </h3>
              <span className="tabular-nums">
                {group.nags} {labels.nags} · {formatPKR(group.amount)}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 text-left text-xs text-zinc-500 dark:border-zinc-800">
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
                      <td className="px-3 py-2">{line.product_name}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {line.nags}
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
    <div className="grid gap-2 border-b border-zinc-200 px-3 py-3 last:border-b-0 sm:grid-cols-[minmax(12rem,2fr)_repeat(3,minmax(6rem,1fr))] dark:border-zinc-800">
      <div>
        <div className="font-semibold">{labels.unclassified}</div>
        <div className="text-xs text-zinc-500">
          {bill.bill_no} · {bill.trader_name}
        </div>
      </div>
      <div>
        <div className="text-xs text-zinc-500">{labels.nags}</div>
        <div className="tabular-nums">{bill.total_nags}</div>
      </div>
      <div>
        <div className="text-xs text-zinc-500">{labels.amount}</div>
        <div className="tabular-nums">{formatPKR(bill.amount)}</div>
      </div>
      <div className="text-xs text-zinc-500">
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
    <section className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="border-b border-zinc-200 px-3 py-2 font-semibold dark:border-zinc-800">
        {purchaserSummary ? labels.purchaserSummary : labels.productSummary}
      </h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-200 text-left text-xs text-zinc-500 dark:border-zinc-800">
            <th className="px-3 py-2">
              {purchaserSummary ? labels.purchaser : labels.product}
            </th>
            <th className="px-3 py-2">{labels.paymentType}</th>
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
              <td className="px-3 py-2">{row.name}</td>
              <td className="px-3 py-2">
                {row.type === "cash"
                  ? labels.cash
                  : row.type === "credit"
                    ? labels.credit
                    : row.type === "unclassified"
                      ? labels.unclassified
                      : "-"}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{row.nags}</td>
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
      <CheckStrip checks={data.checks} />
      <p className="report-print-hide text-xs text-zinc-500">
        {labels.legacyTotalsNote}
      </p>
      <div className="report-print-hide flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={showPurchaserSummary}
          className="rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700"
          onClick={() => setShowPurchaserSummary((visible) => !visible)}
        >
          {labels.purchaserSummary}
        </button>
        <button
          type="button"
          aria-pressed={showProductSummary}
          className="rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700"
          onClick={() => setShowProductSummary((visible) => !visible)}
        >
          {labels.productSummary}
        </button>
      </div>
      {showPurchaserSummary && (
        <SummaryTable data={data} summaryType="purchaser" />
      )}
      {showProductSummary && <SummaryTable data={data} summaryType="product" />}

      {data.rows.length === 0 && (
        <p className="rounded-lg border border-zinc-200 p-4 text-sm text-zinc-500 dark:border-zinc-800">
          {labels.noBillsInRange}
        </p>
      )}
      {data.rows.map((day) => (
        <section
          key={day.date}
          className="daily-sales-day overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
        >
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-3 py-3 dark:border-zinc-800">
            <div>
              <h2 className="font-semibold">{formatDate(day.date)}</h2>
              <p className="text-xs text-zinc-500">
                {day.totals.bill_count} {labels.bills}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
              <span>{labels.nags}: {day.totals.total_nags}</span>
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
      <TotalsBar data={data} />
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
  });

  return (
    <ReportShell
      title={labels.dailySalesTitle}
      description={labels.dailySalesDescription}
      from={range.from}
      to={range.to}
      onRangeChange={setRange}
      initialPreset="today"
      loading={query.isPending}
      error={
        query.isError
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
