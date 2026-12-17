import type { Metadata } from "next";
import { PurchaserStatementView } from "@/components/purchaser-statement-view";
import { biText } from "@/lib/i18n/bi";

export const metadata: Metadata = { title: biText("purchaser.details") };
export const instant = false;

export default async function BuyerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PurchaserStatementView purchaserId={id} />;
}
