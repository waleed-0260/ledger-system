import { apiRequest, buildQuery } from "./client";
import type { BillDirection, DuesListResponse, DuesSummary } from "./types";

export type DueStatusFilter = "open" | "partial" | "settled" | "void" | "overdue";

export type ListDuesParams = {
  trader_id?: string;
  direction?: BillDirection;
  status?: DueStatusFilter;
  from?: string;
  to?: string;
  search?: string;
  page?: number;
  limit?: number;
};

export type DuesSummaryParams = Omit<ListDuesParams, "page" | "limit">;

export function listDues(
  params: ListDuesParams = {}
): Promise<DuesListResponse> {
  const query = buildQuery({
    trader_id: params.trader_id,
    direction: params.direction,
    status: params.status,
    from: params.from,
    to: params.to,
    search: params.search,
    page: params.page ?? 1,
    limit: params.limit ?? 20,
  });
  return apiRequest<DuesListResponse>(`/api/dues${query}`);
}

export function getDuesSummary(
  params: DuesSummaryParams = {}
): Promise<DuesSummary> {
  const query = buildQuery({
    trader_id: params.trader_id,
    direction: params.direction,
    status: params.status,
    from: params.from,
    to: params.to,
    search: params.search,
  });
  return apiRequest<DuesSummary>(`/api/dues/summary${query}`);
}
