import type { Metadata } from "next";
import { DeductionTypesView } from "@/components/deduction-types-view";

export const metadata: Metadata = { title: "Deduction types" };

export default function DeductionTypesPage() {
  return <DeductionTypesView />;
}
