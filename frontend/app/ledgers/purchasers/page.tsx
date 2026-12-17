import type { Metadata } from "next";
import { PurchasersView } from "@/components/purchasers-view";

export const metadata: Metadata = { title: "Buyers" };

export default function PurchasersPage() {
  return <PurchasersView />;
}
