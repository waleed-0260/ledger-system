import { Suspense } from "react";
import type { Metadata } from "next";
import { ReconciliationView } from "@/components/reconciliation-view";

export const metadata: Metadata = { title: "چھ روزہ حساب کی پڑتال" };

export default function ReconciliationPage() {
  return (
    <Suspense fallback={<p role="status">حساب تیار ہو رہا ہے۔۔۔</p>}>
      <ReconciliationView />
    </Suspense>
  );
}
