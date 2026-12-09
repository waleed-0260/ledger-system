import type { Metadata } from "next";
import { NewTransactionWizard } from "@/components/new-transaction-wizard";

export const metadata: Metadata = { title: "New transaction" };

export default function NewTransactionPage() {
  return <NewTransactionWizard />;
}
