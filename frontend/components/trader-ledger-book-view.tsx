"use client";

import { biText as screenText } from "@/lib/i18n/bi";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { listTraders } from "@/lib/api/traders";
import type { Trader } from "@/lib/api/types";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { Bi } from "@/lib/i18n/bi";
import { Pagination } from "./pagination";
import { PageHeader, Pill } from "./primitives";
import { TraderLedgerView } from "./trader-ledger-view";
import { btnGhost, card, cn, input } from "./ui";

const PICKER_SIZE = 8;

export function TraderLedgerBookView() {
  const [selected, setSelected] = useState<Trader | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const debounced = useDebouncedValue(search, 300);
  const term = debounced.trim();

  const { data, isPending, isError } = useQuery({
    queryKey: ["traders", "ledger-picker", { term, page }],
    queryFn: () =>
      listTraders({ search: term, page, limit: PICKER_SIZE }),
  });

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PICKER_SIZE));

  return (
    <div className="space-y-4">
      <PageHeader
        title={<Bi k="trader.ledger" />}
        description={screenText("screen.searchEveryTraderAndOpenTheirRunningLedgerStatementBySt")}
      />

      <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
        <section className={`${card} flex flex-col print:hidden`}>
          <div className="border-b border-zinc-200 p-4 dark:border-zinc-800">
            <input
              className={input}
              placeholder={screenText("screen.searchNamePhoneOrTraderCode")}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <div className="max-h-[30rem] flex-1 divide-y divide-zinc-100 overflow-y-auto dark:divide-zinc-800">
            {isPending && (
              <div className="px-4 py-6 text-sm text-zinc-500">
                <Bi k="state.loading" />
              </div>
            )}
            {isError && (
              <div className="px-4 py-6 text-sm text-red-600">
                {screenText("screen.couldNotLoadTraders")}
              </div>
            )}
            {!isPending && !isError && data?.data.length === 0 && (
              <div className="px-4 py-6 text-sm text-zinc-500">
                <Bi k="state.noRecords" />
              </div>
            )}
            {data?.data.map((trader) => (
              <button
                key={trader.id}
                type="button"
                onClick={() => setSelected(trader)}
                className={cn(
                  "flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition",
                  selected?.id === trader.id
                    ? "bg-emerald-50 dark:bg-emerald-950/40"
                    : "hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {trader.name}
                  </span>
                  {trader.marka && (
                    <span className="block truncate text-xs text-zinc-600 dark:text-zinc-300">
                      {trader.marka}
                    </span>
                  )}
                  <span className="block truncate text-xs text-zinc-500">
                    {trader.trader_code}
                    {trader.phone ? ` · ${trader.phone}` : ""}
                  </span>
                </span>
                {!trader.is_active && <Pill tone="muted">{screenText("screen.inactive")}</Pill>}
              </button>
            ))}
          </div>

          <div className="border-t border-zinc-200 p-3 dark:border-zinc-800">
            <Pagination
              page={page}
              totalPages={totalPages}
              total={total}
              onPageChange={setPage}
            />
          </div>
        </section>

        <section className="min-w-0">
          {selected ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold">{selected.name}</h2>
                  <p className="text-xs text-zinc-500">
                    {selected.trader_code}
                    {selected.phone ? ` · ${selected.phone}` : ""}
                    {selected.city ? ` · ${selected.city}` : ""}
                  </p>
                </div>
                <Link
                  href={`/traders/${selected.id}/ledger`}
                  className={btnGhost}
                >
                  {screenText("screen.openFullPage")}
                </Link>
              </div>
              <TraderLedgerView
                key={selected.id}
                traderId={selected.id}
                showHeader={false}
              />
            </div>
          ) : (
            <div className={`${card} p-6 text-sm text-zinc-500`}>
              <Bi k="trader.select" />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
