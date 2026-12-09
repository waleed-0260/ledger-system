import { apiRequest, buildQuery } from "./client";
import type {
  Account,
  BillDirection,
  CalcMethod,
  DeductionType,
} from "./types";

export type ListDeductionTypesParams = {
  direction?: BillDirection;
  active?: boolean;
};

export type CreateDeductionTypeInput = {
  name: string;
  direction: BillDirection;
  account_id: string;
  default_calc_method: CalcMethod;
  default_value?: string | null;
};

export type UpdateDeductionTypeInput = {
  name?: string;
  account_id?: string;
  default_calc_method?: CalcMethod;
  default_value?: string | null;
  is_active?: boolean;
};

export function listDeductionTypes(
  params: ListDeductionTypesParams = {}
): Promise<DeductionType[]> {
  const query = buildQuery({
    direction: params.direction,
    active:
      params.active === undefined ? undefined : params.active ? "true" : "false",
  });
  return apiRequest<DeductionType[]>(`/api/deduction-types${query}`);
}

export function createDeductionType(
  input: CreateDeductionTypeInput
): Promise<DeductionType> {
  return apiRequest<DeductionType>("/api/deduction-types", {
    method: "POST",
    body: input,
  });
}

export function updateDeductionType(
  id: string,
  input: UpdateDeductionTypeInput
): Promise<DeductionType> {
  return apiRequest<DeductionType>(`/api/deduction-types/${id}`, {
    method: "PATCH",
    body: input,
  });
}

export function listAccounts(): Promise<Account[]> {
  return apiRequest<Account[]>("/api/accounts");
}
