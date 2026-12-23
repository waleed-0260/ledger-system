import { apiRequest } from "./client";

export type Purchaser = { id: string; code: string; buyer_number?: string; name: string; phone: string | null; address: string | null; is_active: boolean; credit_limit: string | null; default_payment_type?: "cash" | "credit" | "bank"; notes?: string | null; opening_balance?: string; created_at: string; total_received?: string; balance?: string };
export type BuyerPaymentType = "cash" | "credit" | "bank";
export type BuyerSummary = { total: number; active: number; inactive: number; totalOutstanding: string; inactiveWithBalance: number; cash_default_count?: number; credit_default_count?: number; total_receivable?: string };
export type BuyerInput = { name: string; phone?: string | null; address?: string | null; credit_limit?: string | null; default_payment_type?: BuyerPaymentType; notes?: string | null; opening_balance?: string; opening_credit?: string; opening_date?: string; confirm_duplicate?: boolean };
export type BuyerUpdate = Partial<Pick<BuyerInput, "name" | "phone" | "address" | "credit_limit" | "default_payment_type" | "notes">> & { debit?: string; credit?: string; is_active?: boolean; confirm_duplicate?: boolean };
export type DuplicateWarning = { duplicate_warning: true; matches: Purchaser[] };
export type PurchaserList = { rows: Purchaser[]; total: number; summary?: BuyerSummary };
export type PurchaserStatement = { purchaser: Purchaser; opening_balance: string; closing_balance: string; balance: string; rows: PurchaserStatementRow[]; total: number; page: number; limit: number };
export type PurchaserStatementRow = { id: string; bill_id: string | null; entry_type: "sale" | "cash_received" | "partial_payment" | "payment" | "return" | "adjustment" | "opening"; entry_date: string; reference_type: string | null; reference_id: string | null; debit: string; credit: string; description: string | null; is_reversal: boolean; reversed_of_id: string | null; created_at: string; updated_at: string; bill_no?: string | null; slip_no?: string | null; opening_balance: string; closing_balance: string; bill_collection: { paid_amount: string; outstanding_amount: string } | null };

export function listPurchasers(params?: { search?: string; limit?: number; page?: number; offset?: number; active?: "all" | "active" | "inactive"; type?: "all" | "cash" | "credit" | "bank" }) {
  const q = new URLSearchParams();
  if (params?.search) q.set("search", params.search);
  if (params?.limit) q.set("limit", String(params.limit));
  if (params?.page) q.set("page", String(params.page));
  else if (params?.offset != null && params?.limit) q.set("page", String(Math.floor(params.offset / params.limit) + 1));
  if (params?.active && params.active !== "all") q.set("active", params.active === "active" ? "true" : "false");
  if (params?.type && params.type !== "all") q.set("type", params.type);
  const s = q.toString();
  return apiRequest<PurchaserList>(`/api/purchasers${s ? `?${s}` : ""}`);
}
export function getBuyerSummary() { return apiRequest<BuyerSummary>("/api/purchasers/summary"); }
export function getPurchaser(id: string) { return apiRequest<{ purchaser: Purchaser }>(`/api/purchasers/${id}`); }
export function getPurchaserDetails(id: string) { return apiRequest<{ purchaser: Purchaser; summary: { saleCount: number; totalPurchases: string; totalPaid: string; lastSaleDate: string | null }; canEditOpening: boolean }>(`/api/purchasers/${id}/details`); }
export function getPurchaserStatement(id: string, params?: { from?: string; to?: string; page?: number; limit?: number }) {
  const q = new URLSearchParams();
  if (params?.from) q.set("from", params.from);
  if (params?.to) q.set("to", params.to);
  if (params?.page) q.set("page", String(params.page));
  if (params?.limit) q.set("limit", String(params.limit));
  const s = q.toString();
  return apiRequest<PurchaserStatement>(`/api/purchasers/${id}/statement${s ? `?${s}` : ""}`);
}
export async function createPurchaser(body: BuyerInput) {
  try {
    return await apiRequest<Purchaser | DuplicateWarning>("/api/purchasers", { method: "POST", body });
  } catch (e: any) {
    if (e?.status === 409 && e?.data?.duplicate_warning) return e.data as DuplicateWarning;
    throw e;
  }
}
export function updatePurchaser(id: string, body: BuyerUpdate) { return apiRequest<Purchaser>(`/api/purchasers/${id}`, { method: "PATCH", body }); }
export function deactivatePurchaser(id: string) { return apiRequest<Purchaser>(`/api/purchasers/${id}`, { method: "DELETE" }); }
export function reactivatePurchaser(id: string) { return apiRequest<Purchaser>(`/api/purchasers/${id}/reactivate`, { method: "POST" }); }
export function receivePurchaserReceipt(id: string, body: { receipt_date: string; amount: string; idempotency_key: string; slip_no?: string | null; notes?: string | null }) { return apiRequest(`/api/purchasers/${id}/receipt`, { method: "POST", body }); }
