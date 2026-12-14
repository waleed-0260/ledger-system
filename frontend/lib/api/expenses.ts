import { apiRequest, buildQuery } from "./client";

export type ExpenseEntry = {
  id: string;
  entry_date: string;
  category_id: string;
  category_code: string;
  category_name_en: string;
  category_name_ur: string;
  amount: string;
  paid_to: string | null;
  payment_method: "cash" | "bank";
  bill_id: string | null;
  trader_id: string | null;
  vehicle_id: string | null;
  source_type: string;
  source_id: string | null;
  entered_by: string | null;
  notes: string | null;
  is_reversal: boolean;
  reverses_entry_id: string | null;
  opening_balance: string;
  closing_balance: string;
  created_by: string | null;
  created_at: string;
};

export type DailyExpenseRow = {
  entry_date: string;
  category_id: string;
  category_code: string;
  name_en: string;
  name_ur: string;
  amount: string;
};

export function listExpenseEntries(params: {
  from?: string;
  to?: string;
  category_id?: string;
  category_code?: string;
  bill_id?: string;
  page?: number;
  limit?: number;
}) {
  const query = buildQuery({
    from: params.from,
    to: params.to,
    category_id: params.category_id,
    category_code: params.category_code,
    bill_id: params.bill_id,
    page: params.page ?? 1,
    limit: params.limit ?? 20,
  });
  return apiRequest<{
    rows: ExpenseEntry[];
    total: number;
    page: number;
    limit: number;
  }>(`/api/ledgers/expenses${query}`);
}

export function getDailyExpenseSummary(params: { from?: string; to?: string }) {
  const query = buildQuery(params);
  return apiRequest<{ rows: DailyExpenseRow[] }>(
    `/api/ledgers/expenses/daily-summary${query}`
  );
}

export function createManualExpense(input: {
  entry_date: string;
  category_code:
    | "commission"
    | "munshiana"
    | "bastoori"
    | "mazdoori"
    | "laaga"
    | "local_kiraaya"
    | "other";
  amount: string;
  paid_to?: string | null;
  payment_method: "cash" | "bank";
  notes?: string | null;
}) {
  return apiRequest<ExpenseEntry>("/api/ledgers/expenses", {
    method: "POST",
    body: input,
  });
}
