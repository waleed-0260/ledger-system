import type { Metadata } from "next";
import { TradersView } from "@/components/traders-view";
import { biText } from "@/lib/i18n/bi";

export const metadata: Metadata = { title: biText("trader.plural") };

export default function TradersPage() {
  return <TradersView />;
}
