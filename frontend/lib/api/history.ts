import { apiRequest, buildQuery } from "./client";
import type { HistoryListResponse } from "./types";

export type ListHistoryParams = {
  trader_id?: string;
  entity_type?: string;
  action?: string;
  from?: string;
  to?: string;
  search?: string;
  page?: number;
  limit?: number;
};

export function listHistory(
  params: ListHistoryParams = {}
): Promise<HistoryListResponse> {
  const query = buildQuery({
    trader_id: params.trader_id,
    entity_type: params.entity_type,
    action: params.action,
    from: params.from,
    to: params.to,
    search: params.search,
    page: params.page ?? 1,
    limit: params.limit ?? 20,
  });
  return apiRequest<HistoryListResponse>(`/api/history${query}`);
}
