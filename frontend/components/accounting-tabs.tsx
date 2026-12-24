"use client";

import type { LabelKey } from "@/lib/i18n/labels";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bi, biText } from "@/lib/i18n/bi";
import { cn } from "./ui";

const TABS: { href: string; key: LabelKey; activePrefix?: string }[] = [
  { href: "/accounting/trader-ledger", key: "trader.ledger" },
  { href: "/accounting/general-ledger", key: "ledger.general" },
  { href: "/accounting/dues", key: "navx.creditPayable" },
  { href: "/accounting/cash-book", key: "ledger.cashBook" },
  { href: "/accounting/history", key: "ledger.history" },
  { href: "/accounting/trial-balance", key: "navx.trialBalance" },
  { href: "/accounting/inayat-sale", key: "field.inayatSale" },
  {
    href: "/accounting/reports/daily-sales",
    key: "report.title",
    activePrefix: "/accounting/reports",
  },
];

export function AccountingTabs() {
  const pathname = usePathname();
  const router = useRouter();
  if (pathname.startsWith("/accounting/reports")) {
    return (
      <div className="flex items-center gap-2 text-sm text-text-secondary print:hidden">
        <span>{biText("billpage.tabAccounting")}</span><span aria-hidden="true">/</span>
        <select className="max-w-[65%] cursor-pointer rounded-md bg-background py-1 font-semibold text-foreground"
          aria-label={biText("screen.accountingSection")} value={TABS[TABS.length - 1].href}
          onChange={event => router.push(event.target.value)}>
          {TABS.map(tab => <option key={tab.href} value={tab.href}>{biText(tab.key)}</option>)}
        </select>
      </div>
    );
  }

  return (
    <div className="flex flex-nowrap gap-1 overflow-x-auto border-b border-zinc-200 print:hidden dark:border-zinc-800">
      {TABS.map(({ href, key, activePrefix }) => {
        const active =
          pathname === href ||
          (activePrefix !== undefined && pathname.startsWith(activePrefix));
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium transition",
              active
                ? "border-emerald-600 text-emerald-700 dark:border-emerald-400 dark:text-emerald-400"
                : "border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
            )}
          >
            <Bi k={key} />
          </Link>
        );
      })}
    </div>
  );
}
