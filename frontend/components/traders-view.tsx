"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listTraders, updateTrader } from "@/lib/api/traders";
import type { Trader } from "@/lib/api/types";
import { formatPKR } from "@/lib/format";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { Bi, biText } from "@/lib/i18n/bi";
import { TraderFormModal } from "./trader-form-modal";
import { PageHeader, Pill, TableMessage } from "./primitives";
import { btnGhost, btnPrimary, btnSecondary, card, input } from "./ui";

const PAGE_SIZE = 20;

export function TradersView() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState<"all" | "true" | "false">(
    "all"
  );
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Trader | null>(null);

  const debounced = useDebouncedValue(search, 300);
  const term = debounced.trim();

  const active =
    activeFilter === "all" ? undefined : activeFilter === "true";

  const { data, isPending, isError } = useQuery({
    queryKey: ["traders", "list", { term, active: activeFilter, page }],
    queryFn: () =>
      listTraders({ search: term, active, page, limit: PAGE_SIZE }),
  });

  const toggle = useMutation({
    mutationFn: (trader: Trader) =>
      updateTrader(trader.id, { is_active: !trader.is_active }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["traders"] });
    },
  });

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function openCreate() {
    setEditing(null);
    setModalOpen(true);
  }

  function openEdit(trader: Trader) {
    setEditing(trader);
    setModalOpen(true);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={<Bi k="trader.plural" />}
        description={`${total} trader${total === 1 ? "" : "s"} in the register.`}
        actions={
          <button type="button" className={btnPrimary} onClick={openCreate}>
            <Bi k="trader.add" layout="stacked" />
          </button>
        }
      />

      <div className={`${card} p-4`}>
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            className={input}
            placeholder={biText("screen.searchNamePhoneOrTraderCode")}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <select
            className={`${input} sm:w-48`}
            value={activeFilter}
            onChange={(e) => {
              setActiveFilter(e.target.value as "all" | "true" | "false");
              setPage(1);
            }}
          >
            <option value="all">{biText("screen.allTraders")}</option>
            <option value="true">{biText("trader.active")}</option>
            <option value="false">{biText("trader.inactive")}</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                <th className="px-2 py-2 font-medium"><Bi k="trader.code" layout="stacked" /></th>
                <th className="px-2 py-2 font-medium">{biText("screen.nameMarka")}</th>
                <th className="px-2 py-2 font-medium"><Bi k="trader.phone" layout="stacked" /></th>
                <th className="px-2 py-2 font-medium">{biText("screen.city")}</th>
                <th className="px-2 py-2 text-right font-medium">Balance (held) / ہمارے پاس</th>
                <th className="px-2 py-2 text-right font-medium">Credit total / جمع رقم</th>
                <th className="px-2 py-2 font-medium">{biText("billpage.status")}</th>
                <th className="px-2 py-2 text-right font-medium">{biText("billpage.actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {isPending && (
                <TableMessage colSpan={8} className="px-2 py-6 text-zinc-500">
                  <Bi k="state.loading" />
                </TableMessage>
              )}
              {isError && (
                <TableMessage colSpan={8} tone="danger" className="px-2 py-6">
                  {biText("screen.couldNotLoadTraders")}
                </TableMessage>
              )}
              {!isPending && !isError && data?.data.length === 0 && (
                <TableMessage colSpan={8} className="px-2 py-6 text-zinc-500">
                  <Bi k="state.noRecords" />
                </TableMessage>
              )}
              {data?.data.map((trader) => (
                <tr
                  key={trader.id}
                  className="hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                >
                  <td className="whitespace-nowrap px-2 py-2 font-mono text-xs text-zinc-500">
                    {trader.trader_code}
                  </td>
                  <td className="px-2 py-2">
                    <div className="font-medium">{trader.name}</div>
                    {trader.marka && (
                      <div className="text-xs text-zinc-500">{trader.marka}</div>
                    )}
                  </td>
                  <td className="px-2 py-2 text-zinc-600 dark:text-zinc-300">
                    {trader.phone ?? "-"}
                  </td>
                  <td className="px-2 py-2 text-zinc-600 dark:text-zinc-300">
                    {trader.city ?? "-"}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">
                    <div className={`font-semibold ${trader.current_balance.startsWith("-") ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400"}`}>
                      {formatPKR(trader.current_balance)}
                    </div>
                    <div className="text-xs text-zinc-500">
                      {trader.current_balance.startsWith("-")
                        ? "Trader owes us"
                        : /^0(?:\.0+)?$/.test(trader.current_balance)
                          ? "Settled"
                          : "Held for trader"}
                    </div>
                  </td>
                  <td className="px-2 py-2 text-right font-medium tabular-nums">
                    {formatPKR(trader.credit_amount)}
                  </td>
                  <td className="px-2 py-2">
                    <Pill tone={trader.is_active ? "success" : "muted"}>
                      {trader.is_active ? "Active" : "Inactive"}
                    </Pill>
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-right">
                    <Link
                      href={`/traders/${trader.id}/ledger`}
                      className={btnGhost}
                    >
                      <Bi k="trader.ledger" layout="stacked" />
                    </Link>
                    <button
                      type="button"
                      className={btnGhost}
                      onClick={() => openEdit(trader)}
                    >
                      <Bi k="trader.edit" layout="stacked" />
                    </button>
                    <button
                      type="button"
                      className={btnGhost}
                      disabled={toggle.isPending}
                      onClick={() => toggle.mutate(trader)}
                    >
                      {trader.is_active ? "Deactivate" : "Activate"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-3 flex items-center justify-between text-sm">
          <span className="text-zinc-500">
            {biText("ledgerpage.page")} {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              className={btnSecondary}
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              {biText("ledgerpage.previous")}
            </button>
            <button
              type="button"
              className={btnSecondary}
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              {biText("ledgerpage.next")}
            </button>
          </div>
        </div>
      </div>

      <TraderFormModal
        open={modalOpen}
        trader={editing}
        onClose={() => setModalOpen(false)}
        onSaved={() => {}}
      />
    </div>
  );
}
