import type { Metadata } from "next";
import { DailyCashReportView } from "@/components/accounting-reports";

export const metadata: Metadata = { title: "Daily Cash" };

export default function DailyCashReportPage() {
  return <DailyCashReportView />;
}
