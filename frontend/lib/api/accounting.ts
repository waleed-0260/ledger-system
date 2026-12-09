import { apiRequest, buildQuery } from "./client";
import type {
  GeneralLedgerResponse,
  JournalEntryDetail,
  TraderLedgerResponse,
  TrialBalanceResponse,
} from "./types";

export type DateRangeParams = {
  from?: string;
  to?: string;
};

export type LedgerParams = DateRangeParams & {
  search?: string;
  page?: number;
  limit?: number;
};

export function getTraderLedger(
  traderId: string,
  params: LedgerParams = {}
): Promise<TraderLedgerResponse> {
  const query = buildQuery({
    from: params.from,
    to: params.to,
    search: params.search,
    page: params.page ?? 1,
    limit: params.limit ?? 50,
  });
  return apiRequest<TraderLedgerResponse>(
    `/api/traders/${traderId}/ledger${query}`
  );
}

export function getAccountLedger(
  accountId: string,
  params: LedgerParams = {}
): Promise<GeneralLedgerResponse> {
  const query = buildQuery({
    from: params.from,
    to: params.to,
    search: params.search,
    page: params.page ?? 1,
    limit: params.limit ?? 50,
  });
  return apiRequest<GeneralLedgerResponse>(
    `/api/ledger/accounts/${accountId}${query}`
  );
}

export function getJournalEntry(entryId: string): Promise<JournalEntryDetail> {
  return apiRequest<JournalEntryDetail>(`/api/journal-entries/${entryId}`);
}

export function getTrialBalance(asOf?: string): Promise<TrialBalanceResponse> {
  const query = buildQuery({ as_of: asOf });
  return apiRequest<TrialBalanceResponse>(
    `/api/reports/trial-balance${query}`
  );
}
