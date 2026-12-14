import type { Metadata } from "next";
import { StockLedgerView } from "@/components/stock-ledger-view";

export const metadata: Metadata = { title: "Stock ledger" };

export default function StockLedgerPage() {
  return <StockLedgerView />;
}
