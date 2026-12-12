import type { Metadata } from "next";
import { InayatReportView } from "@/components/inayat-report-view";

export const metadata: Metadata = { title: "Inayat Sale report" };

export default function InayatSaleReportPage() {
  return <InayatReportView />;
}
