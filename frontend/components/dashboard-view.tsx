"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getDailyCashReport, getDailySalesReport } from "@/lib/api/reports";
import { getDuesSummary } from "@/lib/api/dues";
import { getDailyExpenseSummary } from "@/lib/api/expenses";
import { listBills } from "@/lib/api/bills";
import { listTraders } from "@/lib/api/traders";
import { listPurchasers } from "@/lib/api/purchasers";
import { listStockProducts } from "@/lib/api/stock";
import { formatDate, formatPKR } from "@/lib/format";
import { btnPrimary, btnSecondary, card, cn } from "./ui";
import { PageHeader, Pill, TableMessage } from "./primitives";
import { StatusBadge } from "./status-badge";

function todayISO() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function n(v: string | number | undefined | null) {
  const x = Number(v ?? 0);
  return Number.isFinite(x) ? x : 0;
}

function Metric({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint: string;
  tone?: "default" | "green" | "amber" | "red";
}) {
  const toneClass =
    tone === "green"
      ? "text-primary-green"
      : tone === "amber"
        ? "text-warning"
        : tone === "red"
          ? "text-danger"
          : "text-foreground";
  return (
    <div className={cn(card, "p-5")}>
      <div className="text-sm font-medium text-text-secondary">{label}</div>
      <div className={cn("mt-3 text-2xl font-semibold tracking-tight tabular-nums", toneClass)}>{value}</div>
      <div className="mt-2 text-xs leading-5 text-text-secondary">{hint}</div>
    </div>
  );
}

export function DashboardView() {
  const [today, setToday] = useState("");
  useEffect(() => { setToday(todayISO()); }, []);
  const hasDate = today.length > 0;

  const sales = useQuery({ queryKey: ["dashboard", "sales", today], queryFn: () => getDailySalesReport({ from: today, to: today }), enabled: hasDate });
  const cash = useQuery({ queryKey: ["dashboard", "cash", today], queryFn: () => getDailyCashReport({ from: today, to: today }), enabled: hasDate });
  const dues = useQuery({ queryKey: ["dashboard", "dues"], queryFn: () => getDuesSummary({}) });
  const expenses = useQuery({ queryKey: ["dashboard", "expenses", today], queryFn: () => getDailyExpenseSummary({ from: today, to: today }), enabled: hasDate });
  const recentBills = useQuery({ queryKey: ["dashboard", "recent-bills"], queryFn: () => listBills({ page: 1, limit: 8 }) });
  const traders = useQuery({ queryKey: ["dashboard", "traders"], queryFn: () => listTraders({ active: true, page: 1, limit: 1 }) });
  const buyers = useQuery({ queryKey: ["dashboard", "buyers"], queryFn: () => listPurchasers({ active: "active", page: 1, limit: 1 }) });
  const stock = useQuery({ queryKey: ["dashboard", "stock"], queryFn: () => listStockProducts({ page: 1, limit: 100 }) });

  const expenseTotal = useMemo(
    () => (expenses.data?.rows ?? []).reduce((sum, row) => sum + n(row.amount), 0).toFixed(2),
    [expenses.data]
  );

  const stockAlerts = useMemo(() => {
    const rows = stock.data?.rows ?? [];
    return rows.filter((p) => {
      const threshold = n(p.low_stock_threshold);
      return threshold > 0 && n(p.current_stock) <= threshold;
    });
  }, [stock.data]);

  const salesTotal = sales.data?.totals?.total_sales ?? "0";
  const cashReceived = cash.data?.totals?.cash_in ?? "0";
  const creditSales = sales.data?.totals?.credit_sales ?? "0";
  const receivable = dues.data?.receivable ?? "0";
  const payable = dues.data?.payable ?? "0";
  const vehicleArrivals = sales.data?.totals?.bill_count ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description={`Business overview for ${formatDate(today)}. Figures are loaded from live records.`}
        actions={
          <>
            <Link href="/transactions/new" className={btnPrimary}>New Transaction</Link>
            <Link href="/accounting/reports/daily-sales" className={btnSecondary}>Daily Reports</Link>
          </>
        }
      />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Total daily sales" value={formatPKR(salesTotal)} hint={`${vehicleArrivals} confirmed/recorded bill(s) in selected day`} tone="green" />
        <Metric label="Cash received" value={formatPKR(cashReceived)} hint="Cash movement in (cash book, today)" />
        <Metric label="Credit sales" value={formatPKR(creditSales)} hint="Credit sales total for today" tone="amber" />
        <Metric label="Outstanding receivables" value={formatPKR(receivable)} hint={`${dues.data?.receivable_count ?? 0} open/partial receivable due(s)`} tone="red" />
        <Metric label="Payable to traders" value={formatPKR(payable)} hint={`${dues.data?.payable_count ?? 0} open/partial payable due(s)`} />
        <Metric label="Active traders" value={String(traders.data?.total ?? 0)} hint="Registered active traders" />
        <Metric label="Active buyers" value={String(buyers.data?.total ?? 0)} hint="Registered active buyers" />
        <Metric label="Vehicle arrivals / bills today" value={String(vehicleArrivals)} hint="Bills counted in daily sales report" />
        <Metric label="Daily expenses" value={formatPKR(expenseTotal)} hint="Manual/posted expense entries for today" />
        <Metric label="Stock alerts" value={String(stockAlerts.length)} hint={stockAlerts.length ? "Products at or below low-stock threshold" : "No low-stock products detected"} tone={stockAlerts.length ? "amber" : "default"} />
      </section>

      <section className="grid gap-4 xl:grid-cols-3">
        <div className={cn(card, "p-5 xl:col-span-1")}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">Quick actions</h2>
              <p className="mt-1 text-sm text-text-secondary">Common tasks for daily operations.</p>
            </div>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
            <Link href="/transactions/new" className={cn(btnPrimary, "justify-start")}>New Transaction</Link>
            <Link href="/transactions/new" className={cn(btnSecondary, "justify-start")}>New Vehicle Entry</Link>
            <Link href="/accounting/dues" className={cn(btnSecondary, "justify-start")}>Receive Payment</Link>
            <Link href="/traders" className={cn(btnSecondary, "justify-start")}>Add Trader</Link>
            <Link href="/purchasers" className={cn(btnSecondary, "justify-start")}>Add Buyer</Link>
            <Link href="/accounting/reports/daily-sales" className={cn(btnSecondary, "justify-start")}>Daily Reports</Link>
          </div>
        </div>

        <div className={cn(card, "overflow-hidden xl:col-span-2")}>
          <div className="flex items-center justify-between gap-3 border-b border-border-main px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-foreground">Recent transactions</h2>
              <p className="mt-1 text-sm text-text-secondary">Latest bills from the register.</p>
            </div>
            <Link href="/bills" className="text-sm font-medium text-primary-green hover:underline">View all</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-surface-muted/70 text-left text-xs uppercase tracking-wide text-text-secondary">
                <tr>
                  <th className="px-4 py-3 font-medium">Bill</th>
                  <th className="px-4 py-3 font-medium">Trader</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Net</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-main">
                {recentBills.isLoading && <TableMessage colSpan={5}>Loading recent transactions...</TableMessage>}
                {recentBills.isError && <TableMessage colSpan={5} tone="danger">Could not load recent transactions.</TableMessage>}
                {recentBills.data?.data?.length === 0 && <TableMessage colSpan={5}>No transactions found.</TableMessage>}
                {recentBills.data?.data?.map((bill) => (
                  <tr key={bill.id} className="hover:bg-surface-muted/50">
                    <td className="px-4 py-3">
                      <Link href={`/bills/${bill.id}`} className="font-medium text-foreground hover:text-primary-green">
                        <div>{bill.bill_no}</div>
                        <div className="text-xs text-text-secondary">{bill.vehicle?.vehicle_number || "No vehicle"}</div>
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground">{bill.trader.name}</div>
                      <div className="text-xs text-text-secondary">{bill.trader.trader_code}</div>
                    </td>
                    <td className="px-4 py-3 text-text-secondary">{formatDate(bill.bill_date)}</td>
                    <td className="px-4 py-3"><StatusBadge status={bill.status} /></td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-foreground">{formatPKR(bill.net_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className={cn(card, "p-5")}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">Stock alerts</h2>
              <p className="mt-1 text-sm text-text-secondary">Products at or below configured low-stock threshold.</p>
            </div>
            <Link href="/ledgers/stock" className="text-sm font-medium text-primary-green hover:underline">Open stock</Link>
          </div>
          <div className="mt-4 space-y-3">
            {stock.isLoading && <div className="text-sm text-text-secondary">Loading stock...</div>}
            {stock.isError && <div className="text-sm text-danger">Could not load stock alerts.</div>}
            {!stock.isLoading && !stock.isError && stockAlerts.length === 0 && (
              <div className="rounded-xl border border-dashed border-border-main bg-surface-muted/40 px-4 py-6 text-sm text-text-secondary">
                No stock alerts right now.
              </div>
            )}
            {stockAlerts.slice(0, 6).map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 rounded-xl border border-border-main bg-surface-muted/30 px-4 py-3">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-foreground">{p.name_en}</div>
                  <div className="text-xs text-text-secondary">Threshold {p.low_stock_threshold} {p.unit_code}</div>
                </div>
                <Pill tone="warning">{n(p.current_stock).toLocaleString()} {p.unit_code}</Pill>
              </div>
            ))}
          </div>
        </div>

        <div className={cn(card, "p-5")}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">Business activity</h2>
              <p className="mt-1 text-sm text-text-secondary">Useful operational summaries from live data.</p>
            </div>
            <Link href="/accounting/history" className="text-sm font-medium text-primary-green hover:underline">History</Link>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-border-main bg-surface-muted/30 p-4">
              <div className="text-xs font-medium uppercase tracking-wide text-text-secondary">Cash sales today</div>
              <div className="mt-2 text-lg font-semibold tabular-nums text-foreground">{formatPKR(sales.data?.totals?.cash_sales ?? "0")}</div>
            </div>
            <div className="rounded-xl border border-border-main bg-surface-muted/30 p-4">
              <div className="text-xs font-medium uppercase tracking-wide text-text-secondary">Nags sold today</div>
              <div className="mt-2 text-lg font-semibold tabular-nums text-foreground">{n(sales.data?.totals?.total_nags).toLocaleString()}</div>
            </div>
            <div className="rounded-xl border border-border-main bg-surface-muted/30 p-4">
              <div className="text-xs font-medium uppercase tracking-wide text-text-secondary">Cash out today</div>
              <div className="mt-2 text-lg font-semibold tabular-nums text-foreground">{formatPKR(cash.data?.totals?.cash_out ?? "0")}</div>
            </div>
            <div className="rounded-xl border border-border-main bg-surface-muted/30 p-4">
              <div className="text-xs font-medium uppercase tracking-wide text-text-secondary">Net cash movement</div>
              <div className="mt-2 text-lg font-semibold tabular-nums text-foreground">{formatPKR(cash.data?.totals?.net_movement ?? "0")}</div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
