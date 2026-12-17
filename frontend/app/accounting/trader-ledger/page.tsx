import type { Metadata } from "next";
import { TraderLedgerBookView } from "@/components/trader-ledger-book-view";
import { biText } from "@/lib/i18n/bi";

export const metadata: Metadata = { title: biText("trader.ledger") };

export default function TraderLedgerBookPage() {
  return <TraderLedgerBookView />;
}
