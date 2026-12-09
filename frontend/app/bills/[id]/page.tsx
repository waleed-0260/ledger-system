import { Suspense } from "react";
import { BillDetailView } from "@/components/bill-detail-view";

export default function BillPage() {
  return (
    <Suspense
      fallback={<div className="text-sm text-zinc-500">Loading bill...</div>}
    >
      <BillDetailView />
    </Suspense>
  );
}
