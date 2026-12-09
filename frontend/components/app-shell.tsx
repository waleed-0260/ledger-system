"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { cn } from "./ui";

const navItem =
  "rounded-md px-3 py-1.5 font-medium text-zinc-600 dark:text-zinc-300";

function NavLink({ href, label }: { href: string; label: string }) {
  const pathname = usePathname();
  const active =
    href === "/" ? pathname === "/" : pathname.startsWith(href);
  return (
    <Link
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
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4">
          <Link href="/" className="text-sm font-semibold tracking-tight">
            Trader Accounting
          </Link>
          <nav className="flex items-center gap-1 text-sm">
            <Suspense
              fallback={
                <>
                  <Link href="/" className={navItem}>
                    Dashboard
                  </Link>
                  <Link href="/traders" className={navItem}>
                    Traders
                  </Link>
                </>
              }
            >
              <NavLink href="/" label="Dashboard" />
              <NavLink href="/traders" label="Traders" />
            </Suspense>
            <Link
              href="/transactions/new"
              className="ml-2 rounded-md bg-emerald-600 px-3 py-1.5 font-medium text-white transition hover:bg-emerald-700"
            >
              New Transaction
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        {children}
      </main>
    </>
  );
}
