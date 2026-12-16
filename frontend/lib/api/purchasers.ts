import { apiRequest, buildQuery } from "./client";

export type Purchaser = {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  address: string | null;
  is_active: boolean;
  credit_limit: string | null;
  created_at: string;
  balance?: string;
};

export type PurchaserEntry = {
  id: string;
  entry_date: string;
  purchaser_id: string;
  bill_id: string | null;
  bill_no: string | null;
  entry_type: string;
  description: string | null;
  debit: string;
  credit: string;
  opening_balance: string;
  closing_balance: string;
  payment_status: string;
  source_type: string;
  source_id: string | null;
  is_reversal: boolean;
  notes: string | null;
  created_at: string;
  bill_collection?: {
    billed_amount: string;
    paid_amount: string;
    outstanding_amount: string;
  } | null;
};

export function listPurchasers(params: { search?: string; page?: number; limit?: number } = {}) {
  const query = buildQuery({ search: params.search, page: params.page ?? 1, limit: params.limit ?? 20 });
  return apiRequest<{ rows: Purchaser[]; total: number; page: number; limit: number }>(`/api/ledgers/purchasers${query}`);
}
export function createPurchaser(input: { name: string; phone?: string | null; address?: string | null; is_active?: boolean; credit_limit?: string | null }) {
  return apiRequest<Purchaser>("/api/ledgers/purchasers", { method: "POST", body: input });
}
export function getPurchaserStatement(id: string, params: { from?: string; to?: string; page?: number; limit?: number } = {}) {
  const query = buildQuery({ from: params.from, to: params.to, page: params.page ?? 1, limit: params.limit ?? 20 });
  return apiRequest<{ purchaser: Purchaser; balance: string; rows: PurchaserEntry[]; total: number; page: number; limit: number }>(`/api/ledgers/purchasers/${id}/statement${query}`);
}
export function receivePurchaserReceipt(id: string, input: { receipt_date: string; amount: string; idempotency_key: string; notes?: string | null }) {
  return apiRequest<{ entry?: PurchaserEntry; entry_id?: string; cash_book_entry_id: string; idempotent_replay: boolean }>(`/api/ledgers/purchasers/${id}/receipt`, { method: "POST", body: input });
}
export function getPurchaserOutstanding() {
  return apiRequest<{ rows: (Purchaser & { bucket_0_7: string; bucket_8_30: string; bucket_31_60: string; bucket_60_plus: string })[] }>("/api/ledgers/purchasers/outstanding");
}