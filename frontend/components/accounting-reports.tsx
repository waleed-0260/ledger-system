"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  getDailyCashReport,
  getDailySalesKhasra,
  getVehicleExpenseSaafi,
} from "@/lib/api/reports";
import type {
  DailyCashResponse,
  DailySalesKhasraResponse,
  VehicleExpenseSaafiResponse,
} from "@/lib/api/types";
import { formatDate, formatPKR } from "@/lib/format";
import { FormField, PageHeader, Pill, TableMessage } from "./primitives";
import { btnSecondary, card, cn, input } from "./ui";

const REPORT_TABS = [
  { href: "/accounting/reports/daily-sales", label: "Daily Sales (Khasra)" },
  {
    href: "/accounting/reports/vehicle-expense-saafi",
    label: "Vehicle Expense & Saafi",
  },
  { href: "/accounting/reports/daily-cash", label: "Daily Cash" },
];

export function AccountingReportTabs() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Accounting reports"
      className="flex flex-wrap gap-1 border-b border-zinc-200 print:hidden dark:border-zinc-800"
    >
      {REPORT_TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={cn(
            "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition",
            pathname === tab.href
              ? "border-emerald-600 text-emerald-700 dark:border-emerald-400 dark:text-emerald-400"
              : "border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

function DateRangeControls({
  from,
  to,
  onFromChange,
  onToChange,
}: {
  from: string;
  to: string;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
}) {
  return (
    <section className={`${card} p-4 print:hidden`}>
      <div className="grid gap-3 sm:grid-cols-3">
        <FormField label="From" htmlFor="report-from">
          <input
            id="report-from"
            type="date"
            className={input}
            value={from}
            onChange={(event) => onFromChange(event.target.value)}
          />
        </FormField>
        <FormField label="To" htmlFor="report-to">
          <input
            id="report-to"
            type="date"
            className={input}
            value={to}
            onChange={(event) => onToChange(event.target.value)}
          />
        </FormField>
        <div className="flex items-end justify-end">
          <button
            type="button"
            className={btnSecondary}
            onClick={() => window.print()}
          >
            Print report
          </button>
        </div>
      </div>
    </section>
  );
}

function ReportFrame({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-4">
      <AccountingReportTabs />
      <PageHeader title={title} description={description} />
      {children}
    </div>
  );
}

function ReportState({
  isPending,
  isError,
  label,
}: {
  isPending: boolean;
  isError: boolean;
  label: string;
}) {
  if (isPending) {
    return <p className="p-6 text-sm text-zinc-500">Loading {label}...</p>;
  }
  if (isError) {
    return (
      <p className="p-6 text-sm text-red-600">Could not load {label}.</p>
    );
  }
  return null;
}

function ReconciliationPill({ reconciled }: { reconciled: boolean }) {
  return (
    <Pill tone={reconciled ? "success" : "danger"}>
      {reconciled ? "Reconciled" : "Mismatch"}
    </Pill>
  );
}

function DailySalesTotals({
  data,
}: {
  data: DailySalesKhasraResponse;
}) {
  return (
    <section className={`${card} overflow-x-auto`}>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
            <th className="px-3 py-2">Date</th>
            <th className="px-3 py-2 text-right">Bills</th>
            <th className="px-3 py-2 text-right">Nags</th>
            <th className="px-3 py-2 text-right">Cash</th>
            <th className="px-3 py-2 text-right">Credit</th>
            <th className="px-3 py-2 text-right">Khasra total (gross)</th>
            <th className="px-3 py-2 text-right">Sales lines</th>
            <th className="px-3 py-2">Check</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {data.daily.length === 0 && (
            <TableMessage colSpan={8}>No confirmed vehicle sales.</TableMessage>
          )}
          {data.daily.map((day) => (
            <tr key={day.entry_date}>
              <td className="whitespace-nowrap px-3 py-2">
                {formatDate(day.entry_date)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {day.bill_count}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {day.nags_total}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {formatPKR(day.cash_total)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {formatPKR(day.credit_total)}
              </td>
              <td className="px-3 py-2 text-right font-semibold tabular-nums">
                {formatPKR(day.khasra_total)}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {formatPKR(day.sales_lines_total)}
              </td>
              <td className="px-3 py-2">
                <ReconciliationPill reconciled={day.reconciled} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function DailySalesLines({ data }: { data: DailySalesKhasraResponse }) {
  return (
    <section className={card}>
      <div className="border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <h2 className="text-sm font-semibold">Date → vehicle → purchaser</h2>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Vehicle / bill</th>
              <th className="px-3 py-2">Trader</th>
              <th className="px-3 py-2">Purchaser</th>
              <th className="px-3 py-2">Type</th>
              <th className="px-3 py-2 text-right">Nags</th>
              <th className="px-3 py-2 text-right">Sales total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {data.rows.length === 0 && (
              <TableMessage colSpan={7}>No purchaser sales lines.</TableMessage>
            )}
            {data.rows.map((row) => (
              <tr key={`${row.bill_id}:${row.payment_type}:${row.purchaser_id ?? "cash"}`}>
                <td className="whitespace-nowrap px-3 py-2">
                  {formatDate(row.entry_date)}
                </td>
                <td className="px-3 py-2">
                  <div className="font-medium">{row.vehicle_number}</div>
                  <Link
                    className="text-xs text-emerald-700 hover:underline dark:text-emerald-400"
                    href={`/bills/${row.bill_id}`}
                  >
                    {row.bill_no}
                  </Link>
                </td>
                <td className="px-3 py-2">{row.trader_name}</td>
                <td className="px-3 py-2">
                  {row.purchaser_id ? (
                    <span>
                      {row.purchaser_code ? `${row.purchaser_code} · ` : ""}
                      {row.purchaser_name}
                    </span>
                  ) : (
                    "Naqad"
                  )}
                </td>
                <td className="px-3 py-2">
                  {row.payment_type === "cash" ? "Cash" : "Credit"}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {row.nags}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(row.displayed_amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function DailySalesKhasraReportView() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const query = useQuery({
    queryKey: ["report-daily-sales", from, to],
    queryFn: () =>
      getDailySalesKhasra({
        from: from || undefined,
        to: to || undefined,
      }),
  });

  return (
    <ReportFrame
      title="Daily Sales (Khasra)"
      description="Confirmed, non-void vehicle sales grouped by date, vehicle, purchaser, and cash or credit."
    >
      <DateRangeControls
        from={from}
        to={to}
        onFromChange={setFrom}
        onToChange={setTo}
      />
      {query.data && (
        <>
          <DailySalesTotals data={query.data} />
          <DailySalesLines data={query.data} />
        </>
      )}
      {!query.data && (
        <section className={card}>
          <ReportState
            isPending={query.isPending}
            isError={query.isError}
            label="daily sales report"
          />
        </section>
      )}
    </ReportFrame>
  );
}

function Metric({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className={`${card} p-3`}>
      <div className="text-xs text-zinc-500">{label}</div>
      <div className="mt-1 text-sm font-semibold tabular-nums">
        {formatPKR(value)}
      </div>
    </div>
  );
}

function VehicleExpenseTotals({
  data,
}: {
  data: VehicleExpenseSaafiResponse;
}) {
  const total = data.totals;
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      <Metric label="Gross" value={total.gross} />
      <Metric label="Commission" value={total.commission} />
      <Metric label="Other deductions" value={total.other_deductions} />
      <Metric label="Vehicle expenses" value={total.vehicle_expenses} />
      <Metric label="Total deductions" value={total.total_deductions} />
      <Metric label="Saafi (stored bill net)" value={total.saafi} />
    </div>
  );
}

function VehicleExpenseRows({
  data,
}: {
  data: VehicleExpenseSaafiResponse;
}) {
  return (
    <section className={card}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Vehicle / bill</th>
              <th className="px-3 py-2">Trader</th>
              <th className="px-3 py-2 text-right">Gross</th>
              <th className="px-3 py-2 text-right">Commission</th>
              <th className="px-3 py-2 text-right">Other deductions</th>
              <th className="px-3 py-2 text-right">Vehicle expenses</th>
              <th className="px-3 py-2 text-right">Total deductions</th>
              <th className="px-3 py-2 text-right">Saafi / net</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {data.rows.length === 0 && (
              <TableMessage colSpan={9}>
                No confirmed vehicle bills in this range.
              </TableMessage>
            )}
            {data.rows.map((row) => (
              <tr key={row.bill_id}>
                <td className="whitespace-nowrap px-3 py-2">
                  {formatDate(row.entry_date)}
                </td>
                <td className="px-3 py-2">
                  <div className="font-medium">{row.vehicle_number}</div>
                  <Link
                    className="text-xs text-emerald-700 hover:underline dark:text-emerald-400"
                    href={`/bills/${row.bill_id}`}
                  >
                    {row.bill_no}
                  </Link>
                </td>
                <td className="px-3 py-2">{row.trader_name}</td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(row.gross)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(row.commission)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(row.other_deductions)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(row.vehicle_expenses)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(row.total_deductions)}
                </td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums">
                  {formatPKR(row.saafi)}
                </td>
              </tr>
            ))}
          </tbody>
          {data.rows.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-zinc-300 font-semibold dark:border-zinc-700">
                <td className="px-3 py-2" colSpan={3}>
                  Total ({data.totals.bill_count} bills)
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(data.totals.gross)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(data.totals.commission)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(data.totals.other_deductions)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(data.totals.vehicle_expenses)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(data.totals.total_deductions)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(data.totals.saafi)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  );
}

export function VehicleExpenseSaafiReportView() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const query = useQuery({
    queryKey: ["report-vehicle-expense-saafi", from, to],
    queryFn: () =>
      getVehicleExpenseSaafi({
        from: from || undefined,
        to: to || undefined,
      }),
  });

  return (
    <ReportFrame
      title="Vehicle Expense & Saafi"
      description="Confirmed, non-void vehicle bills using stored gross, deduction, and net amounts."
    >
      <DateRangeControls
        from={from}
        to={to}
        onFromChange={setFrom}
        onToChange={setTo}
      />
      {query.data && (
        <>
          <VehicleExpenseTotals data={query.data} />
          <p className="text-xs text-zinc-500">
            Vehicle expenses are shown separately; total deductions and Saafi
            use the bill’s stored deduction and net amounts.
          </p>
          <VehicleExpenseRows data={query.data} />
        </>
      )}
      {!query.data && (
        <section className={card}>
          <ReportState
            isPending={query.isPending}
            isError={query.isError}
            label="vehicle expense report"
          />
        </section>
      )}
    </ReportFrame>
  );
}

function DailyCashTotals({ data }: { data: DailyCashResponse }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      <Metric label="Opening balance" value={data.opening_balance} />
      <Metric label="Naqad receipts" value={data.totals.naqad_receipts} />
      <Metric label="Other receipts" value={data.totals.other_receipts} />
      <Metric label="Payments" value={data.totals.payments} />
      <Metric label="Cash expenses" value={data.totals.expenses} />
      <Metric label="Closing balance" value={data.closing_balance} />
    </div>
  );
}

function DailyCashRows({ data }: { data: DailyCashResponse }) {
  return (
    <section className={card}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2 text-right">Opening</th>
              <th className="px-3 py-2 text-right">Naqad receipts</th>
              <th className="px-3 py-2 text-right">Cash sales lines</th>
              <th className="px-3 py-2 text-right">Other receipts</th>
              <th className="px-3 py-2 text-right">Payments</th>
              <th className="px-3 py-2 text-right">Expenses</th>
              <th className="px-3 py-2 text-right">Cash in</th>
              <th className="px-3 py-2 text-right">Cash out</th>
              <th className="px-3 py-2 text-right">Closing</th>
              <th className="px-3 py-2">Naqad check</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {data.rows.length === 0 && (
              <TableMessage colSpan={11}>No cash movements.</TableMessage>
            )}
            {data.rows.map((row) => (
              <tr key={row.entry_date}>
                <td className="whitespace-nowrap px-3 py-2">
                  {formatDate(row.entry_date)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(row.opening_balance)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(row.naqad_receipts)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(row.cash_sales_lines)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(row.other_receipts)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(row.payments)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(row.expenses)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(row.cash_in)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(row.cash_out)}
                </td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums">
                  {formatPKR(row.closing_balance)}
                </td>
                <td className="px-3 py-2">
                  <ReconciliationPill reconciled={row.naqad_reconciled} />
                </td>
              </tr>
            ))}
          </tbody>
          {data.rows.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-zinc-300 font-semibold dark:border-zinc-700">
                <td className="px-3 py-2">Range totals</td>
                <td className="px-3 py-2" />
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(data.totals.naqad_receipts)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(data.totals.cash_sales_lines)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(data.totals.other_receipts)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(data.totals.payments)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(data.totals.expenses)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(data.totals.cash_in)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(data.totals.cash_out)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatPKR(data.closing_balance)}
                </td>
                <td className="px-3 py-2">
                  <ReconciliationPill reconciled={data.totals.naqad_reconciled} />
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </section>
  );
}

export function DailyCashReportView() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const query = useQuery({
    queryKey: ["report-daily-cash", from, to],
    queryFn: () =>
      getDailyCashReport({
        from: from || undefined,
        to: to || undefined,
      }),
  });

  return (
    <ReportFrame
      title="Daily Cash"
      description="Naqad sales receipts, other cash receipts, payments, and cash expenses with running opening and closing balances."
    >
      <DateRangeControls
        from={from}
        to={to}
        onFromChange={setFrom}
        onToChange={setTo}
      />
      {query.data && (
        <>
          {!query.data.totals.naqad_reconciled && (
            <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              Naqad receipts do not match cash sales lines for this date range.
            </div>
          )}
          <DailyCashTotals data={query.data} />
          <DailyCashRows data={query.data} />
        </>
      )}
      {!query.data && (
        <section className={card}>
          <ReportState
            isPending={query.isPending}
            isError={query.isError}
            label="daily cash report"
          />
        </section>
      )}
    </ReportFrame>
  );
}
