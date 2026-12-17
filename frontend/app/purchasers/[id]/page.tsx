import type { Metadata } from "next";
import { PurchaserStatementView } from "@/components/purchaser-statement-view";

export const metadata: Metadata = { title: "Buyer details" };

export default async function BuyerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PurchaserStatementView purchaserId={id} />;
}
