import Link from "next/link";
import { Bi } from "@/lib/i18n/bi";
import { ResumeDrafts } from "./resume-drafts";
import { LinkCard } from "./primitives";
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
          <LinkCard
            href="/bills"
            title="Bills by vehicle"
            description="Find every separate bill and its details using a vehicle number."
          />
          <LinkCard
            href="/traders"
            title={<Bi k="trader.plural" />}
            description="Search, register and manage the trader register."
          />
          <LinkCard
            href="/settings/deduction-types"
            title="Deduction types"
            description="Configure the expenses and deductions applied to bills."
          />
          <LinkCard
            href="/accounting/trader-ledger"
            title={<Bi k="trader.ledger" />}
            description="Open any trader's running statement with an opening balance."
          />
          <LinkCard
            href="/accounting/general-ledger"
            title={<Bi k="ledger.general" />}
            description="Follow every posted journal line for a single account."
          />
          <LinkCard
            href="/accounting/dues"
            title="Credit / payable"
            description="Track outstanding payables and receivables per bill."
          />
          <LinkCard
            href="/accounting/history"
            title={<Bi k="ledger.txnHistory" />}
            description="Review the read-only audit trail of all activity."
          />
          <LinkCard
            href="/accounting/trial-balance"
            title="Trial balance"
            description="Check that the books balance after posting."
          />
        </aside>
      </div>
    </div>
  );
}
