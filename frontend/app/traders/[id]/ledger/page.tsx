import type { Metadata } from "next";
import { TraderLedgerView } from "@/components/trader-ledger-view";
import { biText } from "@/lib/i18n/bi";

export const metadata: Metadata = { title: biText("trader.ledger") };
export const instant = false;

export default async function TraderLedgerPage({
  params,
}: PageProps<"/traders/[id]/ledger">) {
  const { id } = await params;
  return <TraderLedgerView traderId={id} />;
}
