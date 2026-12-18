import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { NavLinks } from "./nav-links";
import { Bi } from "@/lib/i18n/bi";

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="border-b border-zinc-200 bg-white print:hidden dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4">
          <Link href="/" className="shrink-0 text-sm font-semibold tracking-tight">
            <Bi k="navx.brand" layout="stacked" />
          </Link>
          <nav className="ml-auto flex min-w-0 items-center gap-1 overflow-x-auto whitespace-nowrap text-sm">
            <Suspense
              fallback={
                <span className="inline-block h-8 w-44 animate-pulse rounded-md bg-zinc-100 dark:bg-zinc-800" />
              }
            >
              <NavLinks />
            </Suspense>
            <Link
              href="/transactions/new"
              className="ml-2 shrink-0 rounded-md bg-emerald-600 px-3 py-1.5 font-medium text-white transition hover:bg-emerald-700"
            >
              <Bi k="navx.newTransaction" layout="stacked" />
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
