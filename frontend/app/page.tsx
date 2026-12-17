import type { Metadata } from "next";
import { DashboardView } from "@/components/dashboard-view";
import { biText } from "@/lib/i18n/bi";

export const metadata: Metadata = { title: biText("nav.dashboard") };

export default function Home() {
  return <DashboardView />;
}
