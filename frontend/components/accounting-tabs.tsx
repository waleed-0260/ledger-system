"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "./ui";

const TABS: { href: string; label: string; activePrefix?: string }[] = [
  { href: "/accounting/trader-ledger", label: "Trader ledger" },
  { href: "/accounting/general-ledger", label: "Account book" },
  { href: "/accounting/dues", label: "Credit / payable" },
  { href: "/accounting/cash-book", label: "Cash book" },
  { href: "/accounting/history", label: "History" },
  { href: "/accounting/trial-balance", label: "Trial balance" },
  { href: "/accounting/inayat-sale", label: "Inayat Sale" },
  {
    href: "/accounting/reports/daily-sales",
    label: "Reports",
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
