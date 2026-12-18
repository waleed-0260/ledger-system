import type { Metadata } from "next";
import { BillDetailView } from "@/components/bill-detail-view";
import { biText } from "@/lib/i18n/bi";

export const metadata: Metadata = { title: biText("billpage.title") };
export const instant = false;

export default async function BillPage({ params }: PageProps<"/bills/[id]">) {
  const { id } = await params;
  return <BillDetailView billId={id} />;
}
