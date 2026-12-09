import { Suspense } from "react";
import { DashboardView } from "@/components/dashboard-view";

export default function Home() {
  return (
    <Suspense
      fallback={<div className="text-sm text-zinc-500">Loading dashboard...</div>}
    >
      <DashboardView />
    </Suspense>
  );
}
