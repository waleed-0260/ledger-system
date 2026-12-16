import { apiRequest, buildQuery } from "./client";
import type {
  DailyCashResponse,
  DailySalesKhasraResponse,
  ReportDateRange,
  VehicleExpenseSaafiResponse,
} from "./types";

type ReportParams = {
  from?: string;
  to?: string;
};

function reportQuery(params: ReportParams) {
  return buildQuery({ from: params.from, to: params.to });
}

export function getDailySalesKhasra(
  params: ReportParams = {}
): Promise<DailySalesKhasraResponse> {
  return apiRequest(`/api/reports/daily-sales${reportQuery(params)}`);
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
