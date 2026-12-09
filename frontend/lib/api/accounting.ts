import { apiRequest, buildQuery } from "./client";
import type {
  GeneralLedgerResponse,
  TraderLedgerResponse,
  TrialBalanceResponse,
} from "./types";

export type DateRangeParams = {
  from?: string;
  to?: string;
};

export function getTraderLedger(
  traderId: string,
  params: DateRangeParams = {}
): Promise<TraderLedgerResponse> {
  const query = buildQuery({ from: params.from, to: params.to });
  return apiRequest<TraderLedgerResponse>(
    `/api/traders/${traderId}/ledger${query}`
  );
}

export function getAccountLedger(
  accountId: string,
  params: DateRangeParams = {}
): Promise<GeneralLedgerResponse> {
  const query = buildQuery({ from: params.from, to: params.to });
  return apiRequest<GeneralLedgerResponse>(
    `/api/ledger/accounts/${accountId}${query}`
  );
}

export function getTrialBalance(asOf?: string): Promise<TrialBalanceResponse> {
  const query = buildQuery({ as_of: asOf });
  return apiRequest<TrialBalanceResponse>(
    `/api/reports/trial-balance${query}`
  );
}
