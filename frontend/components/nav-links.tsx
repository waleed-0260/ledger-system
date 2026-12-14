"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "./ui";

type NavLink = {
  href: string;
  label: string;
  activePrefix?: string;
};

const LINKS: NavLink[] = [
  { href: "/", label: "Dashboard" },
  { href: "/traders", label: "Traders" },
  {
    href: "/accounting/trader-ledger",
    label: "Accounting",
    activePrefix: "/accounting",
  },
  {
    href: "/ledgers/expenses",
    label: "Ledgers",
    activePrefix: "/ledgers",
  },
  { href: "/ledgers/purchasers", label: "Purchasers", activePrefix: "/ledgers/purchasers" },
  { href: "/ledgers/stock", label: "Stock", activePrefix: "/ledgers/stock" },
  { href: "/receiving", label: "Receiving" },
  { href: "/settings/deduction-types", label: "Settings" },
];

export function NavLinks() {
  const pathname = usePathname();

  return (
    <>
      {LINKS.map(({ href, label, activePrefix }) => {
        const active =
          href === "/"
            ? pathname === "/"
            : pathname.startsWith(activePrefix ?? href);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "rounded-md px-3 py-1.5 font-medium transition",
              active
                ? "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-white"
                : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            )}
          >
            {label}
          </Link>
        );
      })}
    </>
  );
}
