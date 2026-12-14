import type { Metadata } from "next";
import { Suspense } from "react";
import { StockProductLedgerView } from "@/components/stock-product-ledger-view";

export const metadata: Metadata = { title: "Product stock ledger" };
export const instant = false;

export default async function StockProductLedgerPage({
  params,
}: {
  params: Promise<{ productId: string }>;
}) {
  const { productId } = await params;
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-xl border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-800" />}>
      <StockProductLedgerView productId={productId} />
    </Suspense>
  );
}
