import type { Metadata } from "next";
import { TraderLedgerView } from "@/components/trader-ledger-view";

export const metadata: Metadata = { title: "Trader ledger" };
export const instant = false;

export default async function TraderLedgerPage({
  params,
}: PageProps<"/traders/[id]/ledger">) {
  const { id } = await params;
  return <TraderLedgerView traderId={id} />;
}
