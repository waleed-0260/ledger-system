"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bi } from "@/lib/i18n/bi";
import { cn } from "./ui";

type NavLink = { href: string; label: ReactNode; activePrefix?: string };

const LINKS: NavLink[] = [
  { href: "/", label: <Bi k="nav.dashboard" layout="stacked" /> },
  { href: "/bills", label: "Bills" },
  { href: "/traders", label: <Bi k="trader.plural" layout="stacked" /> },
  { href: "/accounting/trader-ledger", label: <Bi k="navx.accounting" layout="stacked" />, activePrefix: "/accounting" },
  { href: "/ledgers/expenses", label: <Bi k="navx.ledgers" layout="stacked" />, activePrefix: "/ledgers" },
  {
    href: "/purchasers",
    label: <Bi k="purchaser.buyers" layout="stacked" />,
    activePrefix: "/purchasers",
  },
  {
    href: "/ledgers/stock",
    label: <Bi k="stock.title" layout="stacked" />,
    activePrefix: "/ledgers/stock",
  },
  { href: "/receiving", label: <Bi k="stock.in" layout="stacked" /> },
  { href: "/settings/deduction-types", label: <Bi k="nav.settings" layout="stacked" /> },
];

export function NavLinks() {
  const pathname = usePathname();
  return (
    <>
      {LINKS.map(({ href, label, activePrefix }) => {
        const active = href === "/" ? pathname === "/" : pathname.startsWith(activePrefix ?? href);
        return (
          <Link key={href} href={href} className={cn("shrink-0 rounded-md px-3 py-1.5 font-medium transition", active ? "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-white" : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800")}>
            {label}
          </Link>
        );
      })}
    </>
  );
}
