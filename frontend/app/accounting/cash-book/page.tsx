import type { Metadata } from "next";
import { CashBookView } from "@/components/cash-book-view";

export const metadata: Metadata = { title: "Cash book" };

export default function CashBookPage() {
  return <CashBookView />;
}
