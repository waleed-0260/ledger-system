import { apiRequest, buildQuery } from "./client";
import type {
  Bill,
  BillDetail,
  BillDirection,
  BillDue,
  BillHistoryEntry,
  BillItem,
  BillStatus,
  BillWriteResult,
  CalcMethod,
  JournalEntry,
  Paginated,
  PostingPreview,
} from "./types";

export type ListBillsParams = {
  status?: BillStatus;
  trader_id?: string;
  page?: number;
  limit?: number;
};

export type CreateBillInput = {
  trader_id: string;
  direction?: BillDirection;
  bill_date?: string;
  notes?: string | null;
};

export type UpdateBillInput = {
  bill_date?: string;
  notes?: string | null;
  direction?: BillDirection;
};

export type CreateItemInput = {
  item_name: string;
  quantity: string;
  unit?: string | null;
  rate: string;
};

export type UpdateItemInput = {
  item_name?: string;
  quantity?: string;
  unit?: string | null;
  rate?: string;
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
};

export function listBills(
  params: ListBillsParams = {}
): Promise<Paginated<Bill>> {
  const query = buildQuery({
    status: params.status,
    trader_id: params.trader_id,
    page: params.page ?? 1,
    limit: params.limit ?? 20,
  });
  return apiRequest<Paginated<Bill>>(`/api/bills${query}`);
}

export function getBill(id: string): Promise<BillDetail> {
  return apiRequest<BillDetail>(`/api/bills/${id}`);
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

export function getPostingPreview(billId: string): Promise<PostingPreview> {
  return apiRequest<PostingPreview>(`/api/bills/${billId}/posting-preview`);
}

export function confirmBill(billId: string): Promise<BillConfirmationResult> {
  return apiRequest<BillConfirmationResult>(`/api/bills/${billId}/confirm`, {
    method: "POST",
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

export type { Bill, BillDetail, BillItem };
