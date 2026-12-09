export type BillStatus = "draft" | "confirmed" | "cancelled";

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
};

export type Bill = {
  id: string;
  bill_no: string;
  trader_id: string;
  bill_date: string;
  status: BillStatus;
  gross_amount: string;
  notes: string | null;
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

export type BillDetail = Bill & { items: BillItem[] };

export type Paginated<T> = {
  data: T[];
  page: number;
  limit: number;
  total: number;
};

export type ItemWriteResult = {
  item: BillItem | null;
  bill: { id: string; gross_amount: string };
};
