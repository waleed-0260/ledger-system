import type { Metadata } from "next";
import { PurchasersView } from "@/components/purchasers-view";

export const metadata: Metadata = { title: "Purchaser ledger" };

export default function PurchasersPage() {
  return <PurchasersView />;
}
