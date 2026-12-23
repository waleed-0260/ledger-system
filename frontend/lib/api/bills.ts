import type { QueryClient } from "@tanstack/react-query";
import { apiRequest, buildQuery } from "./client";
import type {
  Bill,
  BillDeduction,
  BillDetail,
  BillDirection,
  BillDue,
  BillIncomingWriteResult,
  BillHistoryEntry,
  BillItem,
  BillPaymentType,
  BillPurchaserSummary,
  BillStatus,
  BillWriteResult,
  CalcMethod,
  InayatMethod,
  JournalEntry,
  Paginated,
  PostingPreview,
} from "./types";

export type ListBillsParams = {
  status?: BillStatus;
  trader_id?: string;
  vehicle_number?: string;
  page?: number;
  limit?: number;
};

export type CreateBillInput = {
  trader_id: string;
  purchaser_id?: string;
  direction?: BillDirection;
  bill_date?: string;
  notes?: string | null;
  inayat_sale_enabled?: boolean;
  laaga_enabled?: boolean;
  laaga_rate?: string;
  laaga_unit?: string;
  vehicle?: {
    vehicle_number: string;
    marka?: string | null;
    arrival_date?: string;
    incoming_items?: Array<{
      product_id?: string | null;
      product_code?: string | null;
      create_product?: boolean;
      item_name: string;
      unit: string;
      quantity: string;
      rate?: string | null;
      payment_type?: BillPaymentType;
      purchaser_id?: string | null;
      inayat_sale_method?: InayatMethod;
      inayat_sale_value?: string;
    }>;
  };
};

export type UpdateBillInput = {
  purchaser_id?: string | null;
  bill_date?: string;
  notes?: string | null;
  direction?: BillDirection;
  inayat_sale_enabled?: boolean;
  laaga_enabled?: boolean;
  laaga_rate?: string;
  laaga_unit?: string;
};

export type CreateItemInput = {
  item_name: string;
  quantity: string;
  unit?: string | null;
  rate: string;
  product_id?: string;
  purchaser_id?: string | null;
  payment_type?: BillPaymentType;
  inayat_sale_method?: InayatMethod;
  inayat_sale_value?: string;
};

export type UpdateItemInput = {
  product_id?: string | null;
  item_name?: string;
  quantity?: string;
  unit?: string | null;
  rate?: string;
  purchaser_id?: string | null;
  payment_type?: BillPaymentType;
  inayat_sale_method?: InayatMethod;
  inayat_sale_value?: string;
};

export type CreateDeductionInput = {
  deduction_type_id: string;
  calc_method: CalcMethod;
  value: string;
  note?: string | null;
};

export type UpdateDeductionInput = {
  calc_method?: CalcMethod;
  value?: string;
  note?: string | null;
};

export type BillConfirmationResult = {
  bill: Bill;
  journal_entry: JournalEntry;
  due: BillDue | null;
  purchaser_entry?: { debit: string } | null;
  purchaser_entries?: Array<{ purchaser_id: string; debit: string }>;
  purchaser_reversal?: { credit: string } | null;
  purchaser_reversals?: Array<{ purchaser_id: string; credit: string }>;
};

export type InayatWriteResult = {
  bill: Bill;
  deductions: BillDeduction[];
  items: BillItem[];
};

export function listBills(
  params: ListBillsParams = {}
): Promise<Paginated<Bill>> {
  const query = buildQuery({
    status: params.status,
    trader_id: params.trader_id,
    vehicle_number: params.vehicle_number,
    page: params.page ?? 1,
    limit: params.limit ?? 20,
  });
  return apiRequest<Paginated<Bill>>(`/api/bills${query}`);
}

export function getBill(id: string): Promise<BillDetail> {
  return apiRequest<BillDetail>(`/api/bills/${id}`);
}

export function getPurchaserSummary(
  id: string
): Promise<BillPurchaserSummary> {
  return apiRequest<BillPurchaserSummary>(
    `/api/bills/${encodeURIComponent(id)}/purchaser-summary`
  );
}

export function createBill(input: CreateBillInput): Promise<Bill> {
  return apiRequest<Bill>("/api/bills", { method: "POST", body: input });
}

export function updateBill(id: string, input: UpdateBillInput): Promise<Bill> {
  return apiRequest<Bill>(`/api/bills/${id}`, { method: "PATCH", body: input });
}

export function cancelBill(id: string): Promise<Bill> {
  return apiRequest<Bill>(`/api/bills/${id}/cancel`, { method: "POST" });
}

export type CreateIncomingItemInput = {
  product_id?: string | null;
  product_code?: string | null;
  create_product?: boolean;
  item_name: string;
  unit: string;
  quantity: string;
  rate?: string | null;
  payment_type?: BillPaymentType;
  purchaser_id?: string | null;
  inayat_sale_method?: InayatMethod | null;
  inayat_sale_value?: string;
};

export type UpdateIncomingItemInput = {
  product_id?: string | null;
  item_name?: string;
  unit?: string;
  quantity?: string;
  rate?: string | null;
  payment_type?: BillPaymentType;
  purchaser_id?: string | null;
  inayat_sale_method?: InayatMethod | null;
  inayat_sale_value?: string;
};

export function addIncomingItem(
  billId: string,
  input: CreateIncomingItemInput
): Promise<BillIncomingWriteResult> {
  return apiRequest<BillIncomingWriteResult>(`/api/bills/${billId}/incoming-items`, {
    method: "POST",
    body: input,
  });
}

export function updateIncomingItem(
  billId: string,
  itemId: string,
  input: UpdateIncomingItemInput
): Promise<BillIncomingWriteResult> {
  return apiRequest<BillIncomingWriteResult>(
    `/api/bills/${billId}/incoming-items/${itemId}`,
    { method: "PATCH", body: input }
  );
}

export function deleteIncomingItem(
  billId: string,
  itemId: string
): Promise<BillIncomingWriteResult> {
  return apiRequest<BillIncomingWriteResult>(
    `/api/bills/${billId}/incoming-items/${itemId}`,
    { method: "DELETE" }
  );
}

export function applyIncomingWriteResult(
  queryClient: QueryClient,
  billId: string,
  result: BillIncomingWriteResult
) {
  queryClient.setQueryData<BillDetail>(["bill", billId], (old) => {
    if (!old) return old;
    let items = old.items;
    if (result.bill_item) {
      const exists = items.some((it) => it.id === result.bill_item?.id);
      items = exists
        ? items.map((it) => (it.id === result.bill_item?.id ? result.bill_item! : it))
        : [...items, result.bill_item];
    } else if (result.removed_bill_item_id) {
      items = items.filter((it) => it.id !== result.removed_bill_item_id);
    }
    return {
      ...old,
      ...result.bill,
      items,
      deductions: result.deductions,
      vehicle_incoming_items: result.vehicle_incoming_items ?? old.vehicle_incoming_items,
      warnings: result.warnings ?? old.warnings,
    };
  });
  queryClient.invalidateQueries({ queryKey: ["bills"] });
}

export function addItem(
  billId: string,
  input: CreateItemInput
): Promise<BillWriteResult> {
  return apiRequest<BillWriteResult>(`/api/bills/${billId}/items`, {
    method: "POST",
    body: input,
  });
}

export function updateItem(
  billId: string,
  itemId: string,
  input: UpdateItemInput
): Promise<BillWriteResult> {
  return apiRequest<BillWriteResult>(`/api/bills/${billId}/items/${itemId}`, {
    method: "PATCH",
    body: input,
  });
}

export function deleteItem(
  billId: string,
  itemId: string
): Promise<BillWriteResult> {
  return apiRequest<BillWriteResult>(`/api/bills/${billId}/items/${itemId}`, {
    method: "DELETE",
  });
}

export function addDeduction(
  billId: string,
  input: CreateDeductionInput
): Promise<BillWriteResult> {
  return apiRequest<BillWriteResult>(`/api/bills/${billId}/deductions`, {
    method: "POST",
    body: input,
  });
}

export function updateDeduction(
  billId: string,
  deductionId: string,
  input: UpdateDeductionInput
): Promise<BillWriteResult> {
  return apiRequest<BillWriteResult>(
    `/api/bills/${billId}/deductions/${deductionId}`,
    { method: "PATCH", body: input }
  );
}

export function deleteDeduction(
  billId: string,
  deductionId: string
): Promise<BillWriteResult> {
  return apiRequest<BillWriteResult>(
    `/api/bills/${billId}/deductions/${deductionId}`,
    { method: "DELETE" }
  );
}

export function recalculate(billId: string): Promise<Bill> {
  return apiRequest<Bill>(`/api/bills/${billId}/recalculate`, {
    method: "POST",
  });
}

export type PurchaserSale = {
  purchaser_id: string | null;
  bill_item_id: string;
  product_id: string;
  quantity: string;
  rate: string;
};

export function getPostingPreview(billId: string, sales: PurchaserSale[] = []): Promise<PostingPreview> {
  return apiRequest<PostingPreview>(`/api/bills/${billId}/posting-preview`, sales.length ? { method: "POST", body: { sales } } : {});
}

export function confirmBill(billId: string, sales: PurchaserSale[] = []): Promise<BillConfirmationResult> {
  return apiRequest<BillConfirmationResult>(`/api/bills/${billId}/confirm`, {
    method: "POST",
    body: { sales },
  });
}

export function voidBill(
  billId: string,
  reason: string
): Promise<BillConfirmationResult> {
  return apiRequest<BillConfirmationResult>(`/api/bills/${billId}/void`, {
    method: "POST",
    body: { reason },
  });
}

export function getBillHistory(billId: string): Promise<BillHistoryEntry[]> {
  return apiRequest<BillHistoryEntry[]>(`/api/bills/${billId}/history`);
}

export type InayatReport = {
  summary: {
    actual_total: string;
    inayat_total: string;
    displayed_total: string;
    bill_count: number;
  };
  traders: Array<{
    trader_id: string;
    trader_code: string;
    trader_name: string;
    trader_marka: string | null;
    actual_total: string;
    inayat_total: string;
    displayed_total: string;
    bill_count: number;
  }>;
  dates: Array<{
    bill_date: string;
    actual_total: string;
    inayat_total: string;
    displayed_total: string;
    bill_count: number;
  }>;
  bills: Array<{
    bill_id: string;
    bill_no: string;
    bill_date: string;
    trader_id: string;
    trader_name: string;
    trader_marka: string | null;
    status: BillStatus;
    actual_total: string;
    inayat_total: string;
    displayed_total: string;
  }>;
};

export function getInayatReport(params: {
  from?: string;
  to?: string;
  trader_id?: string;
  include_cancelled?: string;
}): Promise<InayatReport> {
  const query = buildQuery(params);
  return apiRequest<InayatReport>(`/api/bills/reports/inayat-sale${query}`);
}

export function updateInayat(
  billId: string,
  input: { enabled: boolean; method?: InayatMethod; value?: string }
): Promise<InayatWriteResult> {
  return apiRequest(`/api/bills/${billId}/inayat`, {
    method: "PATCH",
    body: input,
  });
}

export function applyInayatToAll(
  billId: string,
  input: { method: InayatMethod; value: string }
): Promise<InayatWriteResult> {
  return apiRequest(`/api/bills/${billId}/inayat/apply`, {
    method: "POST",
    body: input,
  });
}

export type { Bill, BillDetail, BillItem };
