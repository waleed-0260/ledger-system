import type { Metadata } from "next";
import { VehicleExpenseSaafiReportView } from "@/components/accounting-reports";

export const metadata: Metadata = { title: "Vehicle Expense & Saafi" };

export default function VehicleExpenseSaafiReportPage() {
  return <VehicleExpenseSaafiReportView />;
}
