"use client";

import Link from "next/link";
import { ResumeDrafts } from "./resume-drafts";
import { btnPrimary, card } from "./ui";

export function DashboardView() {
  return (
    <div className="space-y-6">
      <section className={card}>
        <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Start a business transaction
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              Pick a trader, create a bill, then enter the bill details. Drafts
              are saved automatically so you can resume any time.
            </p>
          </div>
          <Link href="/transactions/new" className={btnPrimary}>
            New Transaction
          </Link>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <ResumeDrafts />
        </div>
        <aside className="space-y-3">
          <Link
            href="/traders"
            className={`${card} block p-5 transition hover:border-emerald-400`}
          >
            <h2 className="text-sm font-semibold">Traders</h2>
            <p className="mt-1 text-sm text-zinc-500">
              Search, register and manage the trader register.
            </p>
          </Link>
          <div className={`${card} p-5`}>
            <h2 className="text-sm font-semibold">Next steps</h2>
            <p className="mt-1 text-sm text-zinc-500">
              Expenses &amp; deductions and bill confirmation arrive in the next
              module.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
