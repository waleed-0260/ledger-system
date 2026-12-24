"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bi } from "@/lib/i18n/bi";
import { cn } from "./ui";

type NavItem = { href: string; label: ReactNode; icon: string; activePrefix?: string; section: string };

const ITEMS: NavItem[] = [
  { href: "/", label: <Bi k="nav.dashboard" layout="inline" />, icon: "grid", section: "Overview" },
  { href: "/transactions/new", label: <Bi k="navx.newTransaction" />, icon: "plus", section: "Overview" },
  { href: "/bills", label: <Bi k="screen.transactions" />, icon: "doc", section: "Operations" },
  { href: "/traders", label: <Bi k="trader.plural" layout="inline" />, icon: "users", section: "Operations" },
  { href: "/purchasers", label: <Bi k="purchaser.buyers" layout="inline" />, icon: "buyer", activePrefix: "/purchasers", section: "Operations" },
  { href: "/ledgers/stock", label: <Bi k="stock.title" layout="inline" />, icon: "box", activePrefix: "/ledgers/stock", section: "Operations" },
  { href: "/accounting/trader-ledger", label: <Bi k="navx.accounting" />, icon: "ledger", activePrefix: "/accounting", section: "Finance" },
  { href: "/ledgers/expenses", label: <Bi k="navx.ledgers" layout="inline" />, icon: "expense", activePrefix: "/ledgers/expenses", section: "Finance" },
  { href: "/accounting/reports/daily-sales", label: <Bi k="report.title" layout="inline" />, icon: "report", activePrefix: "/accounting/reports", section: "Finance" },
  { href: "/settings/deduction-types", label: <Bi k="nav.settings" layout="inline" />, icon: "settings", activePrefix: "/settings", section: "System" },
];

const SECTIONS = ["Overview", "Operations", "Finance", "System"] as const;

function Icon({ name }: { name: string }) {
  const c = "h-[18px] w-[18px] shrink-0";
  const p = { className: c, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (name) {
    case "grid": return <svg {...p}><path d="M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z"/></svg>;
    case "plus": return <svg {...p}><path d="M12 5v14M5 12h14"/></svg>;
    case "doc": return <svg {...p}><path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7z"/><path d="M14 2v5h5M9 13h6M9 17h6"/></svg>;
    case "users": return <svg {...p}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>;
    case "buyer": return <svg {...p}><path d="M3 9l1-5h16l1 5"/><path d="M3 9a2 2 0 1 0 4 0 2 2 0 1 0 4 0 2 2 0 1 0 4 0 2 2 0 1 0 4 0"/><path d="M5 22V11.85M19 22V11.85M9 22v-6h6v6"/></svg>;
    case "box": return <svg {...p}><path d="M21 8V16a2 2 0 0 1-1 1.73l-7 4a2 2 0 0 1-2 0l-7-4A2 2 0 0 1 3 16V8"/><path d="m3.3 7 8.7 5 8.7-5M12 22V12"/><path d="m7.5 4.2 8.7 5"/></svg>;
    case "ledger": return <svg {...p}><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><path d="M8 7h8M8 11h6"/></svg>;
    case "expense": return <svg {...p}><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>;
    case "report": return <svg {...p}><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>;
    case "settings": return <svg {...p}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1 1 0 0 0 .2 1.8l.1.1a2 2 0 0 1-2.8 2.8l-.1-.1a1 1 0 0 0-1.8.2 1 1 0 0 0-.2.6V21a2 2 0 0 1-4 0v-.1a1 1 0 0 0-1.8-.2 1 1 0 0 0-1.8-.2l-.1.1a2 2 0 0 1-2.8-2.8l.1-.1a1 1 0 0 0-.2-1.8 1 1 0 0 0-.6-.2H3a2 2 0 0 1 0-4h.1a1 1 0 0 0 .2-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1 1 0 0 0 1.8-.2 1 1 0 0 0 .2-.6V3a2 2 0 0 1 4 0v.1a1 1 0 0 0 1.8.2 1 1 0 0 0 1.8.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1 1 0 0 0 .2 1.8 1 1 0 0 0 .6.2H21a2 2 0 0 1 0 4h-.1a1 1 0 0 0-.6.2z"/></svg>;
    default: return <svg {...p}><circle cx="12" cy="12" r="8"/></svg>;
  }
}

export function isNavActive(pathname: string, href: string, activePrefix?: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(activePrefix ?? href);
}

export function NavLinks({ collapsed, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <div dir="rtl" className="space-y-3">
      {SECTIONS.map((section) => {
        const items = ITEMS.filter((i) => i.section === section);
        return (
          <div key={section}>
            {!collapsed && <div className="mb-2 px-3 text-xs font-semibold text-sidebar-muted"><Bi k={`screen.${section}`} /></div>}
            <div className="space-y-0.5">
              {items.map(({ href, label, icon, activePrefix }) => {
                const active = isNavActive(pathname, href, activePrefix);
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm font-medium transition",
                      active
                        ? "bg-white/10 text-white shadow-sm ring-1 ring-white/10"
                        : "text-sidebar-muted hover:bg-white/[0.06] hover:text-white",
                      collapsed && "justify-center px-2"
                    )}
                  >
                    <Icon name={icon} />
                    <span className={collapsed ? "sr-only" : "min-w-0 leading-6"}>{label}</span>
                    {active && !collapsed && <span className="ms-auto h-1.5 w-1.5 rounded-full bg-primary-green" />}
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function getActiveNavLabel(pathname: string): ReactNode {
  const match = ITEMS.find((i) => isNavActive(pathname, i.href, i.activePrefix));
  return match?.label ?? "خلاصہ";
}
