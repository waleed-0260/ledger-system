"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { listTraders } from "@/lib/api/traders";
import type { Trader, TraderSummary } from "@/lib/api/types";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { Bi, biText } from "@/lib/i18n/bi";
import { btnSecondary, cn, input } from "./ui";
import { TraderFormModal } from "./trader-form-modal";

type Props = {
  value: TraderSummary | null;
  onSelect: (trader: TraderSummary) => void;
  onClear: () => void;
};

export function TraderCombobox({ value, onSelect, onClear }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const [modalOpen, setModalOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const debounced = useDebouncedValue(query, 300);
  const term = debounced.trim();

  const { data, isFetching } = useQuery({
    queryKey: ["traders", "search", term],
    queryFn: () => listTraders({ search: term, limit: 20, active: true }),
    enabled: term.length >= 1,
  });

  const results: Trader[] = data?.data ?? [];

  useEffect(() => {
    if (!open) return;
    function onClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  function choose(trader: TraderSummary) {
    onSelect(trader);
    setQuery("");
    setOpen(false);
    setHighlight(-1);
  }

  if (value) {
    return (
      <div className="flex items-center justify-between rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 dark:border-emerald-800 dark:bg-emerald-950/40">
        <div>
          <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            {value.name}
          </div>
          {value.marka && (
            <div className="text-xs text-zinc-600 dark:text-zinc-300">
              {value.marka}
            </div>
          )}
          <div className="text-xs text-zinc-500 dark:text-zinc-400">
            {value.trader_code}
            {value.phone ? ` · ${value.phone}` : ""}
          </div>
        </div>
        <button type="button" className={btnSecondary} onClick={onClear}>
          <Bi k="billpage.change" layout="stacked" />
        </button>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <input
        className={input}
        value={query}
        placeholder={biText("billpage.searchTrader")}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setHighlight(-1);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            setHighlight((h) => Math.min(h + 1, results.length - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setHighlight((h) => Math.max(h - 1, 0));
          } else if (event.key === "Enter") {
            event.preventDefault();
            const target = results[highlight] ?? results[0];
            if (target) choose(target);
          } else if (event.key === "Escape") {
            setOpen(false);
          }
        }}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
      />

      {open && term.length >= 1 && (
        <div
          id={listId}
          role="listbox"
          className="absolute z-40 mt-1 max-h-72 w-full overflow-auto rounded-md border border-zinc-200 bg-white py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
        >
          {isFetching && results.length === 0 && (
            <div className="px-3 py-2 text-sm text-zinc-500"><Bi k="state.loading" /></div>
          )}

          {!isFetching && results.length === 0 && (
            <div className="px-3 py-2 text-sm text-zinc-500">
              <Bi k="billpage.noTradersMatch" /> &quot;{term}&quot;.
            </div>
          )}

          {results.map((trader, index) => (
            <button
              key={trader.id}
              type="button"
              onMouseEnter={() => setHighlight(index)}
              onClick={() => choose(trader)}
              className={cn(
                "flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm",
                index === highlight
                  ? "bg-emerald-50 dark:bg-emerald-950/40"
                  : "hover:bg-zinc-50 dark:hover:bg-zinc-800"
              )}
            >
              <span>
                <span className="font-medium">{trader.name}</span>
                {trader.marka && (
                  <span className="ml-2 text-xs text-zinc-600 dark:text-zinc-300">
                    {trader.marka}
                  </span>
                )}
                <span className="ml-2 text-xs text-zinc-500">
                  {trader.trader_code}
                </span>
              </span>
              <span className="text-xs text-zinc-500">
                {[trader.phone, trader.city].filter(Boolean).join(" · ")}
              </span>
            </button>
          ))}

          <div className="mt-1 border-t border-zinc-200 pt-1 dark:border-zinc-700">
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="w-full px-3 py-2 text-left text-sm font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
            >
              + <Bi k="trader.add" layout="stacked" />
            </button>
          </div>
        </div>
      )}

      {(!open || term.length < 1) && (
        <div className="mt-2">
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400"
          >
            + <Bi k="trader.add" layout="stacked" />
          </button>
        </div>
      )}

      <TraderFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={(trader) => choose(trader)}
      />
    </div>
  );
}
