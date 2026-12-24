import { apiRequest, buildQuery } from "./client";
import type { BillDirection, Paginated, Trader, TraderWithBalance } from "./types";

export type ListTradersParams = {
  search?: string;
  active?: boolean;
  page?: number;
  limit?: number;
};

export type CreateTraderInput = {
  name: string;
  marka?: string | null;
  phone?: string | null;
  city?: string | null;
  address?: string | null;
  notes?: string | null;
  allow_duplicate_phone?: boolean;
};

export type UpdateTraderInput = {
  name?: string;
  marka?: string | null;
  phone?: string | null;
  city?: string | null;
  address?: string | null;
  notes?: string | null;
  is_active?: boolean;
};

export function listTraders(
  params: ListTradersParams = {}
): Promise<Paginated<TraderWithBalance>> {
  const query = buildQuery({
    search: params.search,
    active:
      params.active === undefined ? undefined : params.active ? "true" : "false",
    page: params.page ?? 1,
    limit: params.limit ?? 20,
  });
  return apiRequest<Paginated<TraderWithBalance>>(`/api/traders${query}`);
}

export function getTrader(id: string): Promise<Trader> {
  return apiRequest<Trader>(`/api/traders/${id}`);
}

export function createTrader(input: CreateTraderInput): Promise<Trader> {
  return apiRequest<Trader>("/api/traders", { method: "POST", body: input });
}

export function updateTrader(
  id: string,
  input: UpdateTraderInput
): Promise<Trader> {
  return apiRequest<Trader>(`/api/traders/${id}`, {
    method: "PATCH",
    body: input,
  });
}

type OpenTraderBill = {
  bill_id: string;
  bill_no: string;
  bill_date: string;
  direction: BillDirection;
  outstanding_amount: string;
};

export function listTraderOpenBills(id: string) {
  return apiRequest<OpenTraderBill[]>("/api/traders/" + id + "/open-bills");
}

export function payTraderBills(id: string, body: {
  direction: BillDirection;
  payment_date: string;
  amount: string;
  note: string;
  idempotency_key: string;
  allocations: { bill_id: string; amount: string; outstanding_amount: string }[];
}) {
  return apiRequest<{
    reference: string;
    payments: { bill_id: string; payment_id: string; payment_no: string; amount: string }[];
  }>("/api/traders/" + id + "/payments", { method: "POST", body });
}
