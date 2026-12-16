import { Suspense } from "react";
import type { Metadata } from "next";
import { DailySalesReportView } from "@/components/daily-sales-report";
import { reportLabels } from "@/lib/i18n/reports";

export const metadata: Metadata = { title: "Daily Sales" };

export default function DailySalesReportPage() {
  return (
    <Suspense fallback={<p role="status">{reportLabels.en.loading}</p>}>
      <DailySalesReportView />
    </Suspense>
  );
}
