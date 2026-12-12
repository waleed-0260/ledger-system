import { apiRequest, buildQuery } from "./client";
import type {
  CashBookDailyResponse,
  CashBookLinesResponse,
  CashBookView,
} from "./types";

export type CashBookParams = {
  from?: string;
  to?: string;
  view?: CashBookView;
  page?: number;
  limit?: number;
};

export function getCashBook(
  params: CashBookParams = {}
): Promise<CashBookDailyResponse | CashBookLinesResponse> {
  const view = params.view ?? "daily";
  const query = buildQuery({
    from: params.from,
    to: params.to,
    view,
    page: params.page ?? 1,
    limit: params.limit ?? 50,
  });
  return apiRequest<CashBookDailyResponse | CashBookLinesResponse>(
    `/api/cash-book${query}`
  );
}
