import type { ReactNode } from "react";
import { AccountingTabs } from "@/components/accounting-tabs";

export default function AccountingLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <div className="space-y-4">
      <AccountingTabs />
      {children}
    </div>
  );
}
