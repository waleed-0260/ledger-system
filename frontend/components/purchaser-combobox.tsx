"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createPurchaser,
  listPurchasers,
  type Purchaser,
} from "@/lib/api/purchasers";
import { ApiError } from "@/lib/api/client";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { formatPKR } from "@/lib/format";
import { FormField } from "./primitives";
import { Modal } from "./modal";
import { btnPrimary, btnSecondary, cn, input, label } from "./ui";

type PurchaserValue = Pick<Purchaser, "id" | "code" | "name"> &
  Partial<Pick<Purchaser, "phone" | "balance">>;

type Props = {
  value: PurchaserValue | null;
  onChange: (purchaser: Purchaser | null) => void;
  disabled?: boolean;
};

export function PurchaserCombobox({ value, onChange, disabled = false }: Props) {
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const inputId = useId();
  const term = useDebouncedValue(open ? query : value?.code ?? query, 300).trim();

  const { data, isFetching } = useQuery({
    queryKey: ["purchasers", "search", term],
    queryFn: () => listPurchasers({ search: term, limit: 20 }),
    enabled: term.length >= 1,
  });
  const results = (data?.rows ?? []).filter((purchaser) => purchaser.is_active);
  const selectedDetails = data?.rows.find(
    (purchaser) => purchaser.id === value?.id
  );

  const create = useMutation({
    mutationFn: createPurchaser,
    onSuccess: (purchaser) => {
      queryClient.invalidateQueries({ queryKey: ["purchasers"] });
      onChange({ ...purchaser, balance: "0.00" });
      setQuery(purchaser.code);
      setOpen(false);
      setModalOpen(false);
      setName("");
      setPhone("");
      setAddress("");
      setCreateError(null);
    },
    onError: (error) => {
      setCreateError(
        error instanceof ApiError ? error.message : "Could not create purchaser"
      );
    },
  });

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

  function choose(purchaser: Purchaser) {
    onChange(purchaser);
    setQuery(purchaser.code);
    setOpen(false);
    setHighlight(-1);
  }

  return (
    <div>
      <FormField label="Purchaser / خریدار" htmlFor={inputId}>
        <div ref={containerRef} className="relative">
          {value && !open ? (
            <div className="flex items-center justify-between gap-3 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 dark:border-emerald-800 dark:bg-emerald-950/40">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">
                  {value.code} · {value.name}
                  {value.phone ? ` · ${value.phone}` : ""}
                </div>
                <div className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                  Current balance / موجودہ بقایا:{" "}
                  {selectedDetails?.balance != null
                    ? formatPKR(selectedDetails.balance)
                    : value.balance != null
                      ? formatPKR(value.balance)
                      : isFetching
                        ? "Loading..."
                        : "—"}
                </div>
              </div>
              {!disabled && (
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    className={btnSecondary}
                    onClick={() => {
                      setQuery(value.code);
                      setOpen(true);
                    }}
                  >
                    Change
                  </button>
                  <button
                    type="button"
                    className={btnSecondary}
                    onClick={() => {
                      onChange(null);
                      setQuery("");
                    }}
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <input
                id={inputId}
                className={input}
                value={query}
                disabled={disabled}
                placeholder="Search name, code or phone..."
                onChange={(event) => {
                  setQuery(event.target.value);
                  setOpen(true);
                  setHighlight(-1);
                }}
                onFocus={() => setOpen(true)}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setOpen(true);
                    setHighlight((current) =>
                      Math.min(current + 1, results.length - 1)
                    );
                  } else if (event.key === "ArrowUp") {
                    event.preventDefault();
                    setHighlight((current) => Math.max(current - 1, 0));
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
                    <div className="px-3 py-2 text-sm text-zinc-500">
                      Searching...
                    </div>
                  )}
                  {!isFetching && results.length === 0 && (
                    <div className="px-3 py-2 text-sm text-zinc-500">
                      No purchasers match “{term}”.
                    </div>
                  )}
                  {results.map((purchaser, index) => (
                    <button
                      key={purchaser.id}
                      type="button"
                      role="option"
                      aria-selected={index === highlight}
                      onMouseEnter={() => setHighlight(index)}
                      onClick={() => choose(purchaser)}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm",
                        index === highlight
                          ? "bg-emerald-50 dark:bg-emerald-950/40"
                          : "hover:bg-zinc-50 dark:hover:bg-zinc-800"
                      )}
                    >
                      <span className="min-w-0 truncate">
                        <span className="font-medium">
                          {purchaser.code} · {purchaser.name}
                        </span>
                        {purchaser.phone && (
                          <span className="ml-2 text-xs text-zinc-500">
                            {purchaser.phone}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-xs text-zinc-500">
                        {formatPKR(purchaser.balance ?? "0")}
                      </span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setCreateError(null);
                      setModalOpen(true);
                    }}
                    className="w-full border-t border-zinc-200 px-3 py-2 text-left text-sm font-medium text-emerald-700 hover:bg-emerald-50 dark:border-zinc-700 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                  >
                    + New purchaser
                  </button>
                </div>
              )}
              {(!open || term.length < 1) && (
                <button
                  type="button"
                  onClick={() => {
                    setCreateError(null);
                    setModalOpen(true);
                  }}
                  className="mt-2 text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  + New purchaser
                </button>
              )}
            </>
          )}
        </div>
      </FormField>
      <Modal
        open={modalOpen}
        title="New purchaser / نیا خریدار"
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <button
              type="button"
              className={btnSecondary}
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="new-purchaser-form"
              className={btnPrimary}
              disabled={!name.trim() || create.isPending}
            >
              {create.isPending ? "Saving..." : "Create purchaser"}
            </button>
          </>
        }
      >
        {createError && (
          <div className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            {createError}
          </div>
        )}
        <form
          id="new-purchaser-form"
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) return;
            create.mutate({
              name: name.trim(),
              phone: phone.trim() || null,
              address: address.trim() || null,
              is_active: true,
            });
          }}
        >
          <div>
            <label className={label} htmlFor="new-purchaser-name">Name</label>
            <input
              id="new-purchaser-name"
              className={input}
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoFocus
            />
          </div>
          <div>
            <label className={label} htmlFor="new-purchaser-phone">Phone</label>
            <input
              id="new-purchaser-phone"
              className={input}
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </div>
          <div>
            <label className={label} htmlFor="new-purchaser-address">Address</label>
            <input
              id="new-purchaser-address"
              className={input}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}
