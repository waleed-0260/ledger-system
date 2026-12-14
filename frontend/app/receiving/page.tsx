import type { Metadata } from "next";
import { Suspense } from "react";
import { StockReceivingView } from "@/components/stock-receiving-view";

export const metadata: Metadata = { title: "Receive stock" };

export default function StockReceivingPage() {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-xl border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-800" />}>
      <StockReceivingView />
    </Suspense>
  );
}
