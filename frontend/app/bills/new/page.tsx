import type { Metadata } from "next";
import { Suspense } from "react";
import { NewTransactionWizard } from "@/components/new-transaction-wizard";

export const metadata: Metadata = { title: "New bill" };
export const instant = false;

export default function NewBillPage() {
  return (
    <Suspense
      fallback={
        <div className="h-96 animate-pulse rounded-xl border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-800" />
      }
    >
      <NewTransactionWizard />
    </Suspense>
  );
}
