import { Suspense } from "react";
import type { Metadata } from "next";
import { AccountingReportTabs } from "@/components/accounting-reports";
import { DailySalesReportView } from "@/components/daily-sales-report";
import { reportLabels } from "@/lib/i18n/reports";

export const metadata: Metadata = { title: "Daily Sales (Khasra)" };

export default function DailySalesReportPage() {
  return (
    <div className="space-y-4">
      <AccountingReportTabs />
      <Suspense fallback={<p role="status">{reportLabels.en.loading}</p>}>
        <DailySalesReportView />
      </Suspense>
    </div>
  );
}
