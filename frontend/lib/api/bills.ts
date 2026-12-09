import { apiRequest, buildQuery } from "./client";
import type {
  Bill,
  BillDetail,
  BillItem,
  BillStatus,
  ItemWriteResult,
  Paginated,
} from "./types";

export type ListBillsParams = {
  status?: BillStatus;
  trader_id?: string;
  page?: number;
  limit?: number;
};

export type CreateBillInput = {
  trader_id: string;
  bill_date?: string;
  notes?: string | null;
};

export type UpdateBillInput = {
  bill_date?: string;
  notes?: string | null;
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
): Promise<ItemWriteResult> {
  return apiRequest<ItemWriteResult>(`/api/bills/${billId}/items`, {
    method: "POST",
    body: input,
  });
}

export function updateItem(
  billId: string,
  itemId: string,
  input: UpdateItemInput
): Promise<ItemWriteResult> {
  return apiRequest<ItemWriteResult>(`/api/bills/${billId}/items/${itemId}`, {
    method: "PATCH",
    body: input,
  });
}

export function deleteItem(
  billId: string,
  itemId: string
): Promise<ItemWriteResult> {
  return apiRequest<ItemWriteResult>(`/api/bills/${billId}/items/${itemId}`, {
    method: "DELETE",
  });
}

export function recalculate(billId: string): Promise<Bill> {
  return apiRequest<Bill>(`/api/bills/${billId}/recalculate`, {
    method: "POST",
  });
}

export type { Bill, BillDetail, BillItem };
