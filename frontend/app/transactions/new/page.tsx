import { Suspense } from "react";
import { NewTransactionWizard } from "@/components/new-transaction-wizard";

export default function NewTransactionPage() {
  return (
    <Suspense
      fallback={<div className="text-sm text-zinc-500">Loading transaction...</div>}
    >
      <NewTransactionWizard />
    </Suspense>
  );
}
