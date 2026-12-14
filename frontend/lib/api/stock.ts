import { apiRequest, buildQuery } from "./client";

export type StockUnit = {
  id: string;
  code: string;
  name: string;
};

export type TraderStockBreakdown = {
  trader_id: string | null;
  trader_name: string;
  quantity: string;
};

export type StockProduct = {
  id: string;
  code: string;
  name_en: string;
  name_ur: string | null;
  category: string | null;
  default_unit_id: string;
  unit_code: string;
  unit_name: string;
  low_stock_threshold: string | null;
  current_stock: string;
  trader_breakdown: TraderStockBreakdown[];
  unallocated_stock: string;
};

export type StockProductsResponse = {
  rows: StockProduct[];
  total: number;
  page: number;
  limit: number;
};

export type StockProductInput = {
  code?: string;
  name_en: string;
  name_ur?: string;
  category?: string;
  default_unit_id: string;
  current_stock?: string;
  low_stock_threshold?: string;
};

export type StockSettings = {
  allow_negative_stock: boolean;
};

export type StockLedgerEntry = {
  id: string;
  entry_date: string;
  entry_type: string;
  product_id: string;
  batch_id: string | null;
  trader_name: string | null;
  vehicle_no: string | null;
  receiving_no: string | null;
  unit_code: string;
  stock_in: string;
  stock_out: string;
  returned: string;
  opening_stock: string;
  closing_stock: string;
  bill_id: string | null;
  bill_no: string | null;
  source_type: string;
  source_id: string | null;
  is_reversal: boolean;
  notes: string | null;
  created_at: string;
};

export type StockProductLedgerResponse = {
  product: StockProduct;
  total: number;
  page: number;
  limit: number;
  rows: StockLedgerEntry[];
};

export type CreateStockReceivingInput = {
  trader_id: string;
  vehicle_no?: string;
  received_date: string;
  lines: Array<{
    product_id: string;
    unit_id: string;
    quantity: string;
  }>;
};

export type StockReceivingResult = {
  id: string;
  receiving_no: string;
  received_date: string;
};

export type CreateStockAdjustmentInput = {
  product_id: string;
  entry_date: string;
  direction: "increase" | "decrease";
  quantity: string;
  reason: string;
};

export type StockAdjustmentResult = {
  adjustment_id: string;
  entries: Array<{
    id: string;
    product_id: string;
    batch_id: string | null;
    entry_type: string;
    stock_in: string;
    stock_out: string;
    returned: string;
  }>;
};

export function listStockProducts(params: {
  search?: string;
  page?: number;
  limit?: number;
} = {}): Promise<StockProductsResponse> {
  return apiRequest<StockProductsResponse>(
    `/api/stock/products${buildQuery({
      search: params.search,
      page: params.page ?? 1,
      limit: params.limit ?? 20,
    })}`
  );
}

export function createStockProduct(
  input: StockProductInput
): Promise<StockProduct> {
  return apiRequest<StockProduct>("/api/stock/products", {
    method: "POST",
    body: input,
  });
}

export function listStockUnits(): Promise<StockUnit[]> {
  return apiRequest<StockUnit[]>("/api/stock/units");
}

export function getStockSettings(): Promise<StockSettings> {
  return apiRequest<StockSettings>("/api/stock/settings");
}

export function updateStockSettings(
  input: StockSettings
): Promise<StockSettings> {
  return apiRequest<StockSettings>("/api/stock/settings", {
    method: "PATCH",
    body: input,
  });
}

export function getStockProductLedger(
  productId: string,
  params: { page?: number; limit?: number } = {}
): Promise<StockProductLedgerResponse> {
  return apiRequest<StockProductLedgerResponse>(
    `/api/stock/products/${encodeURIComponent(productId)}/ledger${buildQuery({
      page: params.page ?? 1,
      limit: params.limit ?? 20,
    })}`
  );
}

export function createStockReceiving(
  input: CreateStockReceivingInput
): Promise<StockReceivingResult> {
  return apiRequest<StockReceivingResult>("/api/stock/receivings", {
    method: "POST",
    body: input,
  });
}

export function createStockAdjustment(
  input: CreateStockAdjustmentInput
): Promise<StockAdjustmentResult> {
  return apiRequest<StockAdjustmentResult>("/api/stock/adjustments", {
    method: "POST",
    body: input,
  });
}
