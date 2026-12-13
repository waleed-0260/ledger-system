import type { Metadata } from "next";
import { PurchaserStatementView } from "@/components/purchaser-statement-view";

export const metadata: Metadata = { title: "Purchaser statement" };
export const instant = false;

export default async function PurchaserStatementPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PurchaserStatementView purchaserId={id} />;
}
