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
