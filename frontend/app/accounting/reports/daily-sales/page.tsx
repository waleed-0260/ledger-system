import type { Metadata } from "next";
import { DailySalesKhasraReportView } from "@/components/accounting-reports";

export const metadata: Metadata = { title: "Daily Sales (Khasra)" };

export default function DailySalesReportPage() {
  return <DailySalesKhasraReportView />;
}
