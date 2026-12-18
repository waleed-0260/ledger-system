import type { Metadata } from "next";
import { GeneralLedgerView } from "@/components/general-ledger-view";

export const metadata: Metadata = { title: "General Ledger / عمومی کھاتہ" };

export default function GeneralLedgerPage() {
  return <GeneralLedgerView />;
}
