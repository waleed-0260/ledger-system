import { apiRequest, buildQuery } from "./client";
import type {
  DailyCashResponse,
  DailySalesReportResponse,
  ReportDateRange,
  ReportSettings,
  VehicleExpenseSaafiResponse,
} from "./types";

type ReportParams = {
  from?: string;
  to?: string;
};

function reportQuery(params: ReportParams) {
  return buildQuery({ from: params.from, to: params.to });
}

export function getReportSettings(): Promise<ReportSettings> {
  return apiRequest("/api/reports/settings");
}

export function updateReportSettings(
  cycleStartWeekday: number
): Promise<ReportSettings> {
  return apiRequest("/api/reports/settings", {
    method: "PATCH",
    body: { cycle_start_weekday: cycleStartWeekday },
  });
}

export function getDailySalesReport(
  range: { from: string; to: string }
): Promise<DailySalesReportResponse> {
  const query =
    range.from === range.to
      ? buildQuery({ date: range.from })
      : buildQuery({ from: range.from, to: range.to });
  return apiRequest(`/api/reports/daily-sales${query}`);
}

export function getVehicleExpenseSaafi(
  params: ReportParams = {}
): Promise<VehicleExpenseSaafiResponse> {
  return apiRequest(
    `/api/reports/vehicle-expense-saafi${reportQuery(params)}`
  );
}

export function getDailyCashReport(
  params: ReportParams = {}
): Promise<DailyCashResponse> {
  return apiRequest(`/api/reports/daily-cash${reportQuery(params)}`);
}

export type { ReportDateRange };

type Party = { id: string; code: string; name: string };
type TraderAmounts = Record<"gross" | "deductions" | "payable" | "receivable" | "received" | "paid", string>;
type BuyerAmounts = Record<"sales" | "recovery" | "linked", string>;
type CashAmounts = Record<"naqad_receipts" | "cash_sales_lines" | "cash_in" | "cash_out" |
  "payments" | "expenses" | "closing" | "difference", string>;

export type Reconciliation = {
  from: string;
  to: string;
  matched: boolean;
  totals: TraderAmounts & BuyerAmounts & CashAmounts & Record<"opening" | "expected" |
    "advance" | "outstanding" | "buyer_opening" | "buyer_closing" | "adjustments" | "total_sales", string>;
  days: (TraderAmounts & BuyerAmounts & CashAmounts & { day: string; matched: boolean })[];
  traders: (TraderAmounts & Party)[];
  buyers: (BuyerAmounts & Party & { opening: string; closing: string; adjustments: string })[];
};

export function getReconciliation(to?: string): Promise<Reconciliation> {
  return apiRequest("/api/reports/reconciliation" + buildQuery({ to }));
}
