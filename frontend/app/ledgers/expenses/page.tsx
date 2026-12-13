import type { Metadata } from "next";
import { ExpenseLedgerView } from "@/components/expense-ledger-view";

export const metadata: Metadata = { title: "Expense ledger" };

export default function ExpenseLedgerPage() {
  return <ExpenseLedgerView />;
}
