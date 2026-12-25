"use client";

import { biText as screenText } from "@/lib/i18n/bi";
import Link from "next/link";
import { useLocalDate } from "@/lib/use-local-date";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getDailyCashReport, getDailySalesReport } from "@/lib/api/reports";
import { getDuesSummary } from "@/lib/api/dues";
import { getDailyExpenseSummary } from "@/lib/api/expenses";
import { listBills } from "@/lib/api/bills";
import { listTraders } from "@/lib/api/traders";
import { getBuyerSummary } from "@/lib/api/purchasers";
import { listStockProducts } from "@/lib/api/stock";
import { formatDate, formatPKR } from "@/lib/format";
import { btnPrimary, btnSecondary, card, cn } from "./ui";
import { PageHeader, Pill, TableMessage } from "./primitives";
import { StatusBadge } from "./status-badge";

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
  const [today] = useLocalDate();
  const hasDate = today.length > 0;

  const sales = useQuery({ queryKey: ["dashboard", "sales", today], queryFn: () => getDailySalesReport({ from: today, to: today }), enabled: hasDate });
  const cash = useQuery({ queryKey: ["dashboard", "cash", today], queryFn: () => getDailyCashReport({ from: today, to: today }), enabled: hasDate });
  const dues = useQuery({ queryKey: ["dashboard", "dues"], queryFn: () => getDuesSummary({}) });
  const expenses = useQuery({ queryKey: ["dashboard", "expenses", today], queryFn: () => getDailyExpenseSummary({ from: today, to: today }), enabled: hasDate });
  const recentBills = useQuery({ queryKey: ["dashboard", "recent-bills"], queryFn: () => listBills({ page: 1, limit: 8 }) });
  const traders = useQuery({ queryKey: ["dashboard", "traders"], queryFn: () => listTraders({ active: true, page: 1, limit: 1 }) });
  const buyers = useQuery({ queryKey: ["buyers-summary"], staleTime: 0, queryFn: getBuyerSummary });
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
  const purchaserDue = buyers.data?.total_receivable ?? buyers.data?.totalOutstanding;
  const traderDue = dues.data?.receivable;
  const receivable = purchaserDue != null && traderDue != null
    ? (Math.round(n(purchaserDue) * 100) + Math.round(n(traderDue) * 100)) / 100
    : null;
  const payable = dues.data?.payable ?? "0";
  const vehicleArrivals = sales.data?.totals?.bill_count ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={screenText("nav.dashboard")}
        description={`Business overview for ${formatDate(today)}. Figures are loaded from live records.`}
        actions={
          <>
            <Link href="/transactions/new" className={btnPrimary}>{screenText("navx.newTransaction")}</Link>
            <Link href="/accounting/reports/reconciliation" className={btnSecondary}>چھ روزہ حساب</Link>
            <Link href="/accounting/reports/daily-sales" className={btnSecondary}>{screenText("screen.dailyReports")}</Link>
          </>
        }
      />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label={screenText("screen.totalDailySales")} value={formatPKR(salesTotal)} hint={`${vehicleArrivals} تصدیق شدہ بل`} tone="green" />
        <Metric label={screenText("pay.cashReceived")} value={formatPKR(cashReceived)} hint={screenText("screen.cashMovementInCashBookToday")} />
        <Metric label={screenText("billpage.creditSales")} value={formatPKR(creditSales)} hint={screenText("screen.creditSalesTotalForToday")} tone="amber" />
        <Metric label={screenText("screen.outstandingReceivables")} value={receivable === null ? "—" : formatPKR(receivable.toFixed(2))} hint={receivable === null ? "—" : `خریدار ${formatPKR(purchaserDue ?? "0")} · بیوپاری ${formatPKR(traderDue ?? "0")}`} tone="red" />
        <Metric label={screenText("screen.payableToTraders")} value={formatPKR(payable)} hint={`${dues.data?.payable_count ?? 0} بقایا بل`} />
        <Metric label={screenText("trader.active")} value={String(traders.data?.total ?? 0)} hint={screenText("screen.registeredActiveTraders")} />
        <Metric label={screenText("screen.activeBuyers")} value={String(buyers.data?.active ?? 0)} hint={screenText("screen.registeredActiveBuyers")} />
        <Metric label={screenText("screen.vehicleArrivalsBillsToday")} value={String(vehicleArrivals)} hint={screenText("screen.billsCountedInDailySalesReport")} />
        <Metric label={screenText("screen.dailyExpenses")} value={formatPKR(expenseTotal)} hint={screenText("screen.manualPostedExpenseEntriesForToday")} />
        <Metric label={screenText("screen.stockAlerts")} value={String(stockAlerts.length)} hint={stockAlerts.length ? "کم اسٹاک والی اشیا" : "کسی شے کا اسٹاک کم نہیں"} tone={stockAlerts.length ? "amber" : "default"} />
      </section>

      <section className="grid gap-4 xl:grid-cols-3">
        <div className={cn(card, "p-5 xl:col-span-1")}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">{screenText("screen.quickActions")}</h2>
              <p className="mt-1 text-sm text-text-secondary">{screenText("screen.commonTasksForDailyOperations")}</p>
            </div>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
            <Link href="/transactions/new" className={cn(btnPrimary, "justify-start")}>{screenText("navx.newTransaction")}</Link>
            <Link href="/transactions/new" className={cn(btnSecondary, "justify-start")}>{screenText("screen.newVehicleEntry")}</Link>
            <Link href="/accounting/dues" className={cn(btnSecondary, "justify-start")}>{screenText("pay.receive")}</Link>
            <Link href="/traders" className={cn(btnSecondary, "justify-start")}>{screenText("trader.add")}</Link>
            <Link href="/purchasers" className={cn(btnSecondary, "justify-start")}>{screenText("screen.addBuyer")}</Link>
            <Link href="/accounting/reports/daily-sales" className={cn(btnSecondary, "justify-start")}>{screenText("screen.dailyReports")}</Link>
          </div>
        </div>

        <div className={cn(card, "overflow-hidden xl:col-span-2")}>
          <div className="flex items-center justify-between gap-3 border-b border-border-main px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-foreground">{screenText("screen.recentTransactions")}</h2>
              <p className="mt-1 text-sm text-text-secondary">{screenText("screen.latestBillsFromTheRegister")}</p>
            </div>
            <Link href="/bills" className="text-sm font-medium text-primary-green hover:underline">{screenText("screen.viewAll")}</Link>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-surface-muted/70 text-left text-xs uppercase tracking-wide text-text-secondary">
                <tr>
                  <th className="px-4 py-3 font-medium">{screenText("billpage.title")}</th>
                  <th className="px-4 py-3 font-medium">{screenText("billpage.trader")}</th>
                  <th className="px-4 py-3 font-medium">{screenText("date.title")}</th>
                  <th className="px-4 py-3 font-medium">{screenText("billpage.status")}</th>
                  <th className="px-4 py-3 text-right font-medium">{screenText("billpage.net")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-main">
                {recentBills.isLoading && <TableMessage colSpan={5}>{screenText("screen.loadingRecentTransactions")}</TableMessage>}
                {recentBills.isError && <TableMessage colSpan={5} tone="danger">{screenText("screen.couldNotLoadRecentTransactions")}</TableMessage>}
                {recentBills.data?.data?.length === 0 && <TableMessage colSpan={5}>{screenText("screen.noTransactionsFound")}</TableMessage>}
                {recentBills.data?.data?.map((bill) => (
                  <tr key={bill.id} className="hover:bg-surface-muted/50">
                    <td className="px-4 py-3">
                      <Link href={`/bills/${bill.id}`} className="font-medium text-foreground hover:text-primary-green">
                        <div>{bill.bill_no}</div>
                        <div className="text-xs text-text-secondary">{bill.vehicle?.vehicle_number || "گاڑی درج نہیں"}</div>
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
              <h2 className="text-base font-semibold text-foreground">{screenText("screen.stockAlerts")}</h2>
              <p className="mt-1 text-sm text-text-secondary">{screenText("screen.productsAtOrBelowConfiguredLowStockThreshold")}</p>
            </div>
            <Link href="/ledgers/stock" className="text-sm font-medium text-primary-green hover:underline">{screenText("screen.openStock")}</Link>
          </div>
          <div className="mt-4 space-y-3">
            {stock.isLoading && <div className="text-sm text-text-secondary">{screenText("screen.loadingStock")}</div>}
            {stock.isError && <div className="text-sm text-danger">{screenText("screen.couldNotLoadStockAlerts")}</div>}
            {!stock.isLoading && !stock.isError && stockAlerts.length === 0 && (
              <div className="rounded-xl border border-dashed border-border-main bg-surface-muted/40 px-4 py-6 text-sm text-text-secondary">
                {screenText("screen.noStockAlertsRightNow")}
              </div>
            )}
            {stockAlerts.slice(0, 6).map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 rounded-xl border border-border-main bg-surface-muted/30 px-4 py-3">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-foreground">{p.name_en}</div>
                  <div className="text-xs text-text-secondary">{screenText("screen.threshold")} {p.low_stock_threshold} {p.unit_code}</div>
                </div>
                <Pill tone="warning">{n(p.current_stock).toLocaleString()} {p.unit_code}</Pill>
              </div>
            ))}
          </div>
        </div>

        <div className={cn(card, "p-5")}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">{screenText("screen.businessActivity")}</h2>
              <p className="mt-1 text-sm text-text-secondary">{screenText("screen.usefulOperationalSummariesFromLiveData")}</p>
            </div>
            <Link href="/accounting/history" className="text-sm font-medium text-primary-green hover:underline">{screenText("billpage.tabHistory")}</Link>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-border-main bg-surface-muted/30 p-4">
              <div className="text-xs font-medium uppercase tracking-wide text-text-secondary">{screenText("screen.cashSalesToday")}</div>
              <div className="mt-2 text-lg font-semibold tabular-nums text-foreground">{formatPKR(sales.data?.totals?.cash_sales ?? "0")}</div>
            </div>
            <div className="rounded-xl border border-border-main bg-surface-muted/30 p-4">
              <div className="text-xs font-medium uppercase tracking-wide text-text-secondary">{screenText("screen.nagsSoldToday")}</div>
              <div className="mt-2 text-lg font-semibold tabular-nums text-foreground">{n(sales.data?.totals?.total_nags).toLocaleString()}</div>
            </div>
            <div className="rounded-xl border border-border-main bg-surface-muted/30 p-4">
              <div className="text-xs font-medium uppercase tracking-wide text-text-secondary">{screenText("screen.cashOutToday")}</div>
              <div className="mt-2 text-lg font-semibold tabular-nums text-foreground">{formatPKR(cash.data?.totals?.cash_out ?? "0")}</div>
            </div>
            <div className="rounded-xl border border-border-main bg-surface-muted/30 p-4">
              <div className="text-xs font-medium uppercase tracking-wide text-text-secondary">{screenText("screen.netCashMovement")}</div>
              <div className="mt-2 text-lg font-semibold tabular-nums text-foreground">{formatPKR(cash.data?.totals?.net_movement ?? "0")}</div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
