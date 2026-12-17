"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bi } from "@/lib/i18n/bi";
import { cn } from "./ui";

const TABS: { href: string; label: ReactNode; activePrefix?: string }[] = [
  { href: "/accounting/trader-ledger", label: <Bi k="trader.ledger" layout="stacked" /> },
  { href: "/accounting/general-ledger", label: <Bi k="ledger.general" layout="stacked" /> },
  { href: "/accounting/dues", label: "Credit / payable" },
  { href: "/accounting/cash-book", label: <Bi k="ledger.cashBook" layout="stacked" /> },
  { href: "/accounting/history", label: <Bi k="ledger.history" layout="stacked" /> },
  { href: "/accounting/trial-balance", label: "Trial balance" },
  { href: "/accounting/inayat-sale", label: <Bi k="field.inayatSale" layout="stacked" /> },
  {
    href: "/accounting/reports/daily-sales",
    label: <Bi k="report.title" layout="stacked" />,
    activePrefix: "/accounting/reports",
  },
];

export function AccountingTabs() {
  const pathname = usePathname();

  return (
    <div className="flex flex-wrap gap-1 border-b border-zinc-200 print:hidden dark:border-zinc-800">
      {TABS.map(({ href, label, activePrefix }) => {
        const active =
          pathname === href ||
          (activePrefix !== undefined && pathname.startsWith(activePrefix));
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition",
              active
                ? "border-emerald-600 text-emerald-700 dark:border-emerald-400 dark:text-emerald-400"
                : "border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
            )}
          >
            {label}
          </Link>
        );
      })}
    </div>
  );
}
