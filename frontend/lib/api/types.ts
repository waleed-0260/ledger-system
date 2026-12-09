export type BillStatus = "draft" | "confirmed" | "cancelled" | "void";

export type BillDirection = "payable_to_trader" | "receivable_from_trader";

export type CalcMethod = "fixed" | "percent";

export type AccountType = "asset" | "liability" | "equity" | "income" | "expense";

export type Trader = {
  id: string;
  trader_code: string;
  name: string;
  phone: string | null;
  city: string | null;
  address: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type TraderSummary = {
  id: string;
  trader_code: string;
  name: string;
  phone: string | null;
  is_active?: boolean;
};

export type Bill = {
  id: string;
  bill_no: string;
  trader_id: string;
  bill_date: string;
  status: BillStatus;
  direction: BillDirection;
  gross_amount: string;
  total_deductions: string;
  net_amount: string;
  notes: string | null;
  confirmed_at: string | null;
  confirmed_by: string | null;
  voided_at: string | null;
  void_reason: string | null;
  created_at: string;
  updated_at: string;
  trader: TraderSummary;
};

export type BillItem = {
  id: string;
  bill_id: string;
  item_name: string;
  quantity: string;
  unit: string | null;
  rate: string;
  amount: string;
  created_at: string;
  updated_at: string;
};

export type BillDeduction = {
  id: string;
  bill_id: string;
  deduction_type_id: string;
  type_name: string;
  deduction_direction: BillDirection;
  type_is_active: boolean;
  account_id: string;
  account_code: string;
  account_name: string;
  calc_method: CalcMethod;
  value: string;
  amount: string;
  note: string | null;
  created_at: string;
  updated_at: string;
};

export type DeductionType = {
  id: string;
  name: string;
  direction: BillDirection;
  account_id: string;
  account_code: string;
  account_name: string;
  default_calc_method: CalcMethod;
  default_value: string | null;
  is_active: boolean;
  created_at: string;
};

export type Account = {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  is_system: boolean;
  is_active: boolean;
  created_at: string;
};

export type JournalLine = {
  id: string;
  entry_id: string;
  account_id: string;
  account_code: string;
  account_name: string;
  trader_id: string | null;
  debit: string;
  credit: string;
  line_note: string | null;
};

export type JournalEntry = {
  id: string;
  entry_no: string;
  entry_date: string;
  source_type: string;
  source_id: string;
  kind: "post" | "reversal";
  reverses_entry_id: string | null;
  description: string | null;
  created_by: string | null;
  created_at: string;
  lines: JournalLine[];
};

export type BillDue = {
  id: string;
  bill_id: string;
  trader_id: string;
  direction: BillDirection;
  original_amount: string;
  paid_amount: string;
  outstanding_amount: string;
  status: "open" | "partial" | "settled" | "void";
  created_at: string;
  updated_at: string;
};

export type BillDetail = Bill & {
  items: BillItem[];
  deductions: BillDeduction[];
  journal_entry: JournalEntry | null;
  due: BillDue | null;
};

export type BillTotals = {
  id: string;
  gross_amount: string;
  total_deductions: string;
  net_amount: string;
};

export type BillWriteResult = {
  bill: BillTotals;
  deductions: BillDeduction[];
  item: BillItem | null;
};

export type PostingPreviewLine = {
  account_id: string;
  account_code: string;
  account_name: string | null;
  trader_id: string | null;
  debit: string;
  credit: string;
  note: string | null;
};

export type PostingPreview = {
  bill: {
    id: string;
    direction: BillDirection;
    gross_amount: string;
    total_deductions: string;
    net_amount: string;
  };
  lines: PostingPreviewLine[];
};

export type BillHistoryEntry = {
  id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  old_data: unknown;
  new_data: unknown;
  actor_id: string | null;
  created_at: string;
};

export type TraderLedgerRow = {
  trader_id: string;
  entry_date: string;
  entry_id: string;
  entry_no: string;
  line_id: string;
  account_code: string;
  account_name: string;
  description: string | null;
  debit: string;
  credit: string;
  running_balance: string;
};

export type TraderLedgerResponse = {
  trader: Trader;
  from: string | null;
  to: string | null;
  rows: TraderLedgerRow[];
  closing_balance: string;
  message: string;
};

export type GeneralLedgerRow = {
  account_id: string;
  account_code: string;
  account_name: string;
  account_type: AccountType;
  entry_date: string;
  entry_id: string;
  entry_no: string;
  line_id: string;
  description: string | null;
  debit: string;
  credit: string;
  running_debit_minus_credit: string;
};

export type GeneralLedgerResponse = {
  account: {
    id: string;
    code: string;
    name: string;
    type: AccountType;
    is_active: boolean;
  };
  from: string | null;
  to: string | null;
  rows: GeneralLedgerRow[];
};

export type TrialBalanceRow = {
  account_id: string;
  account_code: string;
  account_name: string;
  account_type: AccountType;
  total_debit: string;
  total_credit: string;
};

export type TrialBalanceResponse = {
  as_of: string | null;
  rows: TrialBalanceRow[];
  totals: { debit: string; credit: string };
  balanced: boolean;
};

export type Paginated<T> = {
  data: T[];
  page: number;
  limit: number;
  total: number;
};
