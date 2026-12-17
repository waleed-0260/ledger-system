import type { Metadata } from "next";
import { PurchasersView } from "@/components/purchasers-view";
import { biText } from "@/lib/i18n/bi";

export const metadata: Metadata = { title: biText("purchaser.plural") };

export default function PurchasersPage() {
  return <PurchasersView />;
}
