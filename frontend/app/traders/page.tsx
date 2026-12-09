import { Suspense } from "react";
import { TradersView } from "@/components/traders-view";

export default function TradersPage() {
  return (
    <Suspense
      fallback={<div className="text-sm text-zinc-500">Loading traders...</div>}
    >
      <TradersView />
    </Suspense>
  );
}
