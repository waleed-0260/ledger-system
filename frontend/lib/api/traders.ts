import { apiRequest, buildQuery } from "./client";
import type { Paginated, Trader, TraderWithBalance } from "./types";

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
