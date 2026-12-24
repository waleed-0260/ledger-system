export type BillStatus = "draft" | "confirmed" | "cancelled" | "void";

export type BillDirection = "payable_to_trader" | "receivable_from_trader";
export type BillPaymentType = "cash" | "credit";

export type CalcMethod = "fixed" | "percent";
export type InayatMethod = "per_unit" | "percent" | "fixed_total";

export type AccountType = "asset" | "liability" | "equity" | "income" | "expense";

export type Trader = {
  id: string;
  trader_code: string;
  name: string;
  marka: string | null;
  phone: string | null;
  city: string | null;
  address: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type TraderWithBalance = Trader & {
  receivable: string;
  payable: string;
  current_balance: string;
  credit_amount: string;
};

export type TraderSummary = {
  id: string;
  trader_code: string;
  name: string;
  marka: string | null;
  phone: string | null;
  is_active?: boolean;
};

export type Bill = {
  id: string;
  bill_no: string;
  trader_id: string;
  purchaser_id: string | null;
  purchaser_name: string | null;
  purchaser_code: string | null;
  vehicle_id: string | null;
  vehicle: VehicleSummary | null;
  cash_sales_total: string;
  credit_sales_total: string;
  nags_sold_total: string;
  bill_date: string;
  status: BillStatus;
  direction: BillDirection;
  gross_amount: string;
  total_deductions: string;
  net_amount: string;
  inayat_sale_enabled: boolean;
  laaga_enabled: boolean;
  laaga_rate: string;
  laaga_unit: string;
  laaga_amount: string;
  actual_sales_total: string;
  inayat_sale_total: string;
  displayed_sales_total: string;
  notes: string | null;
  confirmed_at: string | null;
  confirmed_by: string | null;
  voided_at: string | null;
  void_reason: string | null;
  created_at: string;
  updated_at: string;
  trader: TraderSummary;
};

export type VehicleSummary = {
  id: string;
  vehicle_number: string;
  marka: string | null;
  arrival_date: string;
};

export type VehicleIncomingItem = {
  id: string;
  bill_id: string;
  vehicle_id: string;
  bill_item_id: string | null;
  product_id: string | null;
  item_name: string;
  unit: string;
  quantity: string;
  rate: string | null;
  payment_type: BillPaymentType;
  purchaser_id: string | null;
  purchaser_name: string | null;
  purchaser_code: string | null;
  inayat_sale_method: InayatMethod | null;
  inayat_sale_value: string;
  actual_sales_rate: string | null;
  inayat_sale_rate: string;
  inayat_sale_amount: string;
  rate_with_inayat: string | null;
  actual_sales_amount: string;
  displayed_sales_amount: string;
  created_at: string;
  bill_item_updated_at: string | null;
};

export type BillIncomingWriteResult = {
  item?: VehicleIncomingItem | null;
  bill_item?: BillItem | null;
  removed_bill_item_id?: string | null;
  bill: BillTotals;
  deductions: BillDeduction[];
  vehicle_incoming_items: VehicleIncomingItem[];
  warnings?: VehicleBillWarning[];
};

export type VehicleBillWarning = {
  product_id: string;
  product_name: string;
  incoming_nags: string;
  sold_nags: string;
};

export type BillItem = {
  id: string;
  bill_id: string;
  product_id: string | null;
  item_name: string;
  purchaser_id: string | null;
  payment_type: BillPaymentType | null;
  quantity: string;
  unit: string | null;
  rate: string;
  amount: string;
  actual_sales_rate: string;
  inayat_sale_method: InayatMethod | null;
  inayat_sale_value: string;
  inayat_sale_rate: string;
  inayat_sale_amount: string;
  rate_with_inayat: string;
  actual_sales_amount: string;
  displayed_sales_amount: string;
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
  entry_component: string | null;
  is_memo: boolean;
  memo_amount: string;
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
  due_date: string | null;
  created_at: string;
  updated_at: string;
};

export type PaymentStatus = "posted" | "reversed";

export type Payment = {
  id: string;
  payment_no: string;
  idempotency_key: string;
  bill_id: string;
  bill_no: string;
  trader_id: string;
  trader_name: string;
  trader_marka: string | null;
  direction: BillDirection;
  payment_date: string;
  amount: string;
  method: "cash";
  reference: string | null;
  note: string | null;
  status: PaymentStatus;
  reversed_at: string | null;
  reverse_reason: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type PaymentResult = {
  payment: Payment;
  due: BillDue | null;
  journal_entry: JournalEntry | null;
  idempotent_replay?: boolean;
};

export type PaymentDetail = Payment & {
  journal_entry: JournalEntry | null;
};

export type BillDetail = Bill & {
  items: BillItem[];
  deductions: BillDeduction[];
  vehicle_incoming_items: VehicleIncomingItem[];
  warnings: VehicleBillWarning[];
  journal_entry: JournalEntry | null;
  due: BillDue | null;
  payments: Payment[];
  purchaser_collection: {
    billed_amount: string;
    paid_amount: string;
    outstanding_amount: string;
  } | null;
};

export type BillTotals = {
  id: string;
  gross_amount: string;
  total_deductions: string;
  net_amount: string;
  cash_sales_total: string;
  credit_sales_total: string;
  nags_sold_total: string;
  actual_sales_total: string;
  inayat_sale_total: string;
  displayed_sales_total: string;
  laaga_enabled: boolean;
  laaga_rate: string;
  laaga_unit: string;
  laaga_amount: string;
};

export type BillWriteResult = {
  bill: BillTotals;
  deductions: BillDeduction[];
  item: BillItem | null;
  warnings?: VehicleBillWarning[];
};

export type BillPurchaserSummaryRow = {
  payment_type: BillPaymentType;
  purchaser_id: string | null;
  purchaser_name: string;
  purchaser_code: string | null;
  nags: string;
  displayed_amount: string;
};

export type BillPurchaserSummary = {
  bill_id: string;
  rows: BillPurchaserSummaryRow[];
};

export type PostingPreviewLine = {
  account_id: string;
  account_code: string;
  account_name: string | null;
  trader_id: string | null;
  debit: string;
  credit: string;
  note: string | null;
  entry_component: string | null;
  is_memo: boolean;
  memo_amount: string;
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

export type JournalEntryDetail = JournalEntry & {
  bill: { id: string; bill_no: string; trader_id: string } | null;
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
  source_type: string;
  bill_id: string | null;
  bill_no: string | null;
};

export type LedgerTotals = {
  debit: string;
  credit: string;
};

export type TraderLedgerResponse = {
  trader: Trader;
  from: string | null;
  to: string | null;
  search: string | null;
  page: number;
  limit: number;
  rows: TraderLedgerRow[];
  total: number;
  totals: LedgerTotals;
  opening_balance: string;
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
  source_type: string;
  bill_id: string | null;
  bill_no: string | null;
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
  search: string | null;
  page: number;
  limit: number;
  rows: GeneralLedgerRow[];
  total: number;
  totals: LedgerTotals;
  opening_balance: string;
  closing_balance: string;
  message: string;
};

export type DueStatus = "open" | "partial" | "settled" | "void" | "overdue";

export type BillDueRow = {
  id: string;
  bill_id: string;
  bill_no: string;
  bill_date: string;
  bill_status: BillStatus;
  trader_id: string;
  trader_code: string;
  trader_name: string;
  direction: BillDirection;
  gross_amount: string;
  total_deductions: string;
  net_amount: string;
  original_amount: string;
  paid_amount: string;
  outstanding_amount: string;
  status: "open" | "partial" | "settled" | "void";
  status_label: DueStatus;
  due_date: string | null;
  is_overdue: boolean;
  created_at: string;
  updated_at: string;
};

export type DuesSummary = {
  payable: string;
  receivable: string;
  payable_count: number;
  receivable_count: number;
};

export type DuesListResponse = {
  data: BillDueRow[];
  page: number;
  limit: number;
  total: number;
  summary: DuesSummary;
};

export type HistoryRow = {
  id: string;
  created_at: string;
  entity_type: string;
  action: string;
  entity_id: string;
  bill_id: string | null;
  bill_no: string | null;
  bill_date: string | null;
  journal_entry_id: string | null;
  entry_no: string | null;
  trader_id: string | null;
  trader_code: string | null;
  trader_name: string | null;
  gross_amount: string | null;
  net_amount: string | null;
  bill_status: BillStatus | null;
  actor_id: string | null;
  transaction_type: string;
  reference: string;
  description: string | null;
};

export type HistoryListResponse = {
  data: HistoryRow[];
  page: number;
  limit: number;
  total: number;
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

export type CashBookView = "daily" | "lines";

export type CashBookTotals = {
  cash_in: string;
  cash_out: string;
};

export type CashBookDailyRow = {
  entry_date: string;
  cash_in: string;
  cash_out: string;
  net_movement: string;
  closing_balance: string;
};

export type CashBookLineRow = {
  line_id: string;
  entry_id: string;
  entry_no: string;
  entry_date: string;
  source_type: string;
  payment_id: string | null;
  payment_no: string | null;
  bill_id: string | null;
  direction: BillDirection | null;
  trader_id: string | null;
  trader_name: string | null;
  reference: string | null;
  description: string | null;
  cash_in: string;
  cash_out: string;
  running_balance: string;
};

type CashBookBase = {
  from: string | null;
  to: string | null;
  page: number;
  limit: number;
  opening_balance: string;
  closing_balance: string;
  totals: CashBookTotals;
  total: number;
};

export type CashBookDailyResponse = CashBookBase & {
  view: "daily";
  rows: CashBookDailyRow[];
};

export type CashBookLinesResponse = CashBookBase & {
  view: "lines";
  rows: CashBookLineRow[];
};

export type CashBookResponse = CashBookDailyResponse | CashBookLinesResponse;

export type ReportDateRange = {
  from: string | null;
  to: string | null;
};

export type ReportSettings = {
  cycle_start_weekday: number;
};

export type DailySalesLine = {
  id: string;
  product_id: string | null;
  product_name: string;
  quantity: string;
  unit: string | null;
  nags: string;
  rate: string;
  amount: string;
  payment_type: "cash" | "credit";
};

export type DailySalesPurchaserGroup = {
  purchaser_id: string | null;
  purchaser_name: string;
  payment_type: "cash" | "credit";
  nags: string;
  amount: string;
  lines: DailySalesLine[];
};

export type DailySalesVehicleBill = {
  type: "vehicle";
  bill_id: string;
  bill_no: string;
  date: string;
  trader_id: string;
  trader_name: string;
  vehicle_id: string;
  vehicle_number: string;
  marka: string | null;
  total_nags: string;
  cash_sales: string;
  credit_sales: string;
  gross: string;
  purchaser_groups: DailySalesPurchaserGroup[];
};

export type DailySalesLegacyBill = {
  type: "unclassified";
  bill_id: string;
  bill_no: string;
  date: string;
  trader_id: string;
  trader_name: string;
  total_nags: string;
  amount: string;
  gross: string;
};

export type DailySalesBill = DailySalesVehicleBill | DailySalesLegacyBill;

export type DailySalesTotals = {
  bill_count: number;
  total_nags: string;
  cash_sales: string;
  credit_sales: string;
  total_sales: string;
};

export type DailySalesSummaryCheck = {
  name: string;
  expected: string;
  actual: string;
  ok: boolean;
};

export type DailySalesReportResponse = {
  meta: { from: string; to: string; timezone: string };
  rows: Array<{
    date: string;
    bills: DailySalesBill[];
    totals: DailySalesTotals;
  }>;
  totals: DailySalesTotals;
  checks: DailySalesSummaryCheck[];
  summaries: {
    by_purchaser: Array<{
      purchaser_id: string | null;
      purchaser_name: string;
      payment_type: "cash" | "credit" | "unclassified";
      amount: string;
      nags: string;
    }>;
    by_product: Array<{
      product_id: string | null;
      product_name: string;
      amount: string;
      nags: string;
    }>;
  };
};

export type VehicleExpenseSaafiRow = {
  entry_date: string;
  bill_id: string;
  bill_no: string;
  vehicle_id: string;
  vehicle_number: string;
  vehicle_marka: string | null;
  trader_id: string;
  trader_name: string;
  gross: string;
  commission: string;
  other_deductions: string;
  vehicle_expenses: string;
  total_deductions: string;
  saafi: string;
};

export type VehicleExpenseSaafiResponse = ReportDateRange & {
  totals: Omit<VehicleExpenseSaafiRow, "entry_date" | "bill_id" | "bill_no" | "vehicle_id" | "vehicle_number" | "vehicle_marka" | "trader_id" | "trader_name"> & {
    bill_count: number;
  };
  rows: VehicleExpenseSaafiRow[];
};

export type DailyCashRow = {
  entry_date: string;
  naqad_receipts: string;
  other_receipts: string;
  payments: string;
  expenses: string;
  cash_in: string;
  cash_out: string;
  net_movement: string;
  cash_sales_lines: string;
  naqad_reconciled: boolean;
  opening_balance: string;
  closing_balance: string;
};

export type DailyCashResponse = ReportDateRange & {
  opening_balance: string;
  closing_balance: string;
  totals: {
    naqad_receipts: string;
    other_receipts: string;
    payments: string;
    expenses: string;
    cash_in: string;
    cash_out: string;
    net_movement: string;
    cash_sales_lines: string;
    opening_balance: string;
    closing_balance: string;
    naqad_reconciled: boolean;
  };
  rows: DailyCashRow[];
};

export type Paginated<T> = {
  data: T[];
  page: number;
  limit: number;
  total: number;
};
