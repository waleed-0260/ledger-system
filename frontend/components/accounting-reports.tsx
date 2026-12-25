"use client";

import { biText as screenText } from "@/lib/i18n/bi";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  getDailyCashReport,
  getVehicleExpenseSaafi,
} from "@/lib/api/reports";
import type {
  DailyCashResponse,
  VehicleExpenseSaafiResponse,
} from "@/lib/api/types";
import { DailySalesReportView } from "./daily-sales-report";
import { formatDate, formatPKR } from "@/lib/format";
import { ReportShell } from "./report-shell";
import { Pill, TableMessage } from "./primitives";
import { card, cn } from "./ui";

const REPORT_TABS = [
  { href: "/accounting/reports/reconciliation", label: "چھ روزہ حساب" },
  { href: "/accounting/reports/daily-sales", label: "روزانہ فروخت (خسرہ)" },
  {
    href: "/accounting/reports/vehicle-expense-saafi",
    label: "گاڑی کا خرچ اور صافی",
  },
  { href: "/accounting/reports/daily-cash", label: "روزانہ نقد حساب" },
];

export function AccountingReportTabs() {
  const pathname = usePathname();

  return (
    <nav
      aria-label={screenText("screen.accountingReports")}
      className="grid grid-cols-2 gap-1 rounded-xl border bg-surface p-1 shadow-sm sm:flex sm:flex-wrap print:hidden"
    >
      {REPORT_TABS.map((tab) => (
        <Link
          key={tab.href}
          aria-current={pathname === tab.href ? "page" : undefined}
          href={tab.href}
          className={cn(
            "flex items-center justify-center rounded-lg px-1 py-2 text-center text-xs font-semibold transition sm:px-4 sm:text-sm",
            pathname === tab.href
              ? "bg-primary-green-soft text-emerald-800 dark:text-emerald-300"
              : "text-text-secondary hover:bg-surface-muted hover:text-foreground"
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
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
    return <p className="p-6 text-sm text-text-secondary">{screenText("state.loading")} {label}...</p>;
  }
  if (isError) {
    return (
      <p className="p-6 text-sm text-red-600">{screenText("screen.couldNotLoad")} {label}.</p>
    );
  }
  return null;
}

function ReconciliationPill({ reconciled }: { reconciled: boolean }) {
  return (
    <Pill tone={reconciled ? "success" : "danger"}>
      {reconciled ? "حساب برابر" : "فرق"}
    </Pill>
  );
}

export function DailySalesKhasraReportView() {
  return <DailySalesReportView />;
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
      <div className="text-xs text-text-secondary">{label}</div>
      <div className="mt-1 break-words text-base font-semibold tabular-nums">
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
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-6">
      <Metric label={screenText("billpage.gross")} value={total.gross} />
      <Metric label={screenText("field.commission")} value={total.commission} />
      <Metric label={screenText("screen.otherDeductions")} value={total.other_deductions} />
      <Metric label={screenText("report.vehicleExpenses")} value={total.vehicle_expenses} />
      <Metric label={screenText("veh.totalDeductions")} value={total.total_deductions} />
      <Metric label={screenText("screen.saafiStoredBillNet")} value={total.saafi} />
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
        <table className="w-full min-w-[850px] text-sm">
          <thead>
            <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-text-secondary dark:border-zinc-800">
              <th className="px-3 py-2">{screenText("date.title")}</th>
              <th className="px-3 py-2">{screenText("screen.vehicleBill")}</th>
              <th className="px-3 py-2">{screenText("billpage.trader")}</th>
              <th className="px-3 py-2 text-right">{screenText("billpage.gross")}</th>
              <th className="px-3 py-2 text-right">{screenText("field.commission")}</th>
              <th className="px-3 py-2 text-right">{screenText("screen.otherDeductions")}</th>
              <th className="px-3 py-2 text-right">{screenText("report.vehicleExpenses")}</th>
              <th className="px-3 py-2 text-right">{screenText("veh.totalDeductions")}</th>
              <th className="px-3 py-2 text-right">{screenText("screen.saafiNet")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {data.rows.length === 0 && (
              <TableMessage colSpan={9}>
                {screenText("screen.noConfirmedVehicleBillsInThisRange")}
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
                <td className="px-3 py-2" data-print-verbatim>{row.trader_name}</td>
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
                  کل بل ({data.totals.bill_count})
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
    enabled: !from || !to || from <= to,
    queryFn: () =>
      getVehicleExpenseSaafi({
        from: from || undefined,
        to: to || undefined,
      }),
  });

  return (
    <div className="space-y-4">
      <AccountingReportTabs />
      <ReportShell from={from} to={to} onRangeChange={range => { setFrom(range.from); setTo(range.to); }}
      title={screenText("screen.vehicleExpenseSaafi")}
      description={screenText("screen.grossSalesDeductionsAndNetAmountsByVehicle")}
    >
      {query.data && (
        <>
          <VehicleExpenseTotals data={query.data} />
          <p className="text-xs text-text-secondary">
            {screenText("screen.vehicleExpensesAreShownSeparatelyFromBillDeductionsAndN")}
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
    </ReportShell>
    </div>
  );
}

function DailyCashTotals({ data }: { data: DailyCashResponse }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-6">
      <Metric label={screenText("balance.opening")} value={data.opening_balance} />
      <Metric label={screenText("screen.naqadReceipts")} value={data.totals.naqad_receipts} />
      <Metric label={screenText("screen.otherReceipts")} value={data.totals.other_receipts} />
      <Metric label={screenText("pay.payments")} value={data.totals.payments} />
      <Metric label={screenText("screen.cashExpenses")} value={data.totals.expenses} />
      <Metric label={screenText("balance.closing")} value={data.closing_balance} />
    </div>
  );
}

function DailyCashRows({ data }: { data: DailyCashResponse }) {
  return (
    <section className={card}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[850px] text-sm">
          <thead>
            <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-text-secondary dark:border-zinc-800">
              <th className="px-3 py-2">{screenText("date.title")}</th>
              <th className="px-3 py-2 text-right">{screenText("screen.opening")}</th>
              <th className="px-3 py-2 text-right">{screenText("screen.naqadReceipts")}</th>
              <th className="px-3 py-2 text-right">{screenText("screen.cashSalesLines")}</th>
              <th className="px-3 py-2 text-right">{screenText("screen.otherReceipts")}</th>
              <th className="px-3 py-2 text-right">{screenText("pay.payments")}</th>
              <th className="px-3 py-2 text-right">{screenText("screen.expenses")}</th>
              <th className="px-3 py-2 text-right">{screenText("screen.cashIn")}</th>
              <th className="px-3 py-2 text-right">{screenText("screen.cashOut")}</th>
              <th className="px-3 py-2 text-right">{screenText("screen.closing")}</th>
              <th className="px-3 py-2">{screenText("screen.naqadCheck")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {data.rows.length === 0 && (
              <TableMessage colSpan={11}>{screenText("screen.noCashMovements")}</TableMessage>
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
                <td className="px-3 py-2">{screenText("screen.rangeTotals")}</td>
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
    enabled: !from || !to || from <= to,
    queryFn: () =>
      getDailyCashReport({
        from: from || undefined,
        to: to || undefined,
      }),
  });

  return (
    <div className="space-y-4">
      <AccountingReportTabs />
      <ReportShell from={from} to={to} onRangeChange={range => { setFrom(range.from); setTo(range.to); }}
      title={screenText("screen.dailyCash")}
      description={screenText("screen.openingBalanceCashReceivedPaymentsAndClosingBalanceByDa")}
    >
      {query.data && (
        <>
          {!query.data.totals.naqad_reconciled && (
            <div className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
              {screenText("screen.naqadReceiptsDoNotMatchCashSalesLinesForThisDateRange")}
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
            label={screenText("report.dailyCash")}
          />
        </section>
      )}
    </ReportShell>
    </div>
  );
}
