import type { Metadata } from "next";
import { BillDetailView } from "@/components/bill-detail-view";

export const metadata: Metadata = { title: "Bill" };
export const instant = false;

export default async function BillPage({ params }: PageProps<"/bills/[id]">) {
  const { id } = await params;
  return <BillDetailView billId={id} />;
}
