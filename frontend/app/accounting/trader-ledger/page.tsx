import type { Metadata } from "next";
import { TraderLedgerBookView } from "@/components/trader-ledger-book-view";

export const metadata: Metadata = { title: "Trader ledger" };

export default function TraderLedgerBookPage() {
  return <TraderLedgerBookView />;
}
