"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/client";
import { createTrader, updateTrader } from "@/lib/api/traders";
import type { Trader, TraderSummary } from "@/lib/api/types";
import { btnPrimary, btnSecondary, input, label } from "./ui";

type Props = {
  open: boolean;
  onClose: () => void;
  onSaved: (trader: TraderSummary) => void;
  trader?: Trader | null;
};

type DialogProps = Omit<Props, "open">;

type FormState = {
  name: string;
  phone: string;
  city: string;
  address: string;
  notes: string;
};

const EMPTY: FormState = { name: "", phone: "", city: "", address: "", notes: "" };

function initialForm(trader?: Trader | null): FormState {
  if (!trader) return EMPTY;
  return {
    name: trader.name,
    phone: trader.phone ?? "",
    city: trader.city ?? "",
    address: trader.address ?? "",
    notes: trader.notes ?? "",
  };
}

export function TraderFormModal({ open, onClose, onSaved, trader }: Props) {
  if (!open) return null;
  return (
    <TraderFormDialog
      key={trader ? `edit-${trader.id}` : "new"}
      onClose={onClose}
      onSaved={onSaved}
      trader={trader}
    />
  );
}

function TraderFormDialog({ onClose, onSaved, trader }: DialogProps) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<FormState>(() => initialForm(trader));
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<TraderSummary | null>(null);

  const isEdit = Boolean(trader);

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["traders"] });

  const create = useMutation({
    mutationFn: createTrader,
    onSuccess: invalidate,
  });
  const update = useMutation({
    mutationFn: (input: { id: string } & FormState) => {
      const { id, ...rest } = input;
      return updateTrader(id, {
        name: rest.name,
        phone: rest.phone || null,
        city: rest.city || null,
        address: rest.address || null,
        notes: rest.notes || null,
      });
    },
    onSuccess: invalidate,
  });

  const payload = () => ({
    name: form.name.trim(),
    phone: form.phone.trim() || null,
    city: form.city.trim() || null,
    address: form.address.trim() || null,
    notes: form.notes.trim() || null,
  });

  async function submit(allowDuplicate = false) {
    setError(null);
    if (!form.name.trim()) {
      setError("Name is required");
      return;
    }

    try {
      let saved: Trader;
      if (isEdit && trader) {
        saved = await update.mutateAsync({ id: trader.id, ...form });
      } else {
        saved = await create.mutateAsync({
          ...payload(),
          allow_duplicate_phone: allowDuplicate,
        });
      }
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409 && err.body.existing) {
          setDuplicate(err.body.existing);
          setError("This phone number already belongs to an active trader.");
        } else {
          setError(err.message);
        }
      } else {
        setError("Something went wrong");
      }
    }
  }

  const pending = create.isPending || update.isPending;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? "Edit trader" : "Register new trader"}
        className="w-full max-w-lg rounded-lg border border-zinc-200 bg-white p-5 shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            {isEdit ? "Edit trader" : "Register new trader"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2 py-1 text-sm text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            {error}
            {duplicate && (
              <div className="mt-2 rounded-md bg-white/70 p-2 text-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
                <div className="font-medium">{duplicate.name}</div>
                <div className="text-xs text-zinc-500">
                  {duplicate.trader_code}
                  {duplicate.phone ? ` · ${duplicate.phone}` : ""}
                </div>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    className={btnSecondary}
                    onClick={() => {
                      onSaved(duplicate);
                      onClose();
                    }}
                  >
                    Use existing
                  </button>
                  <button
                    type="button"
                    className={btnPrimary}
                    disabled={pending}
                    onClick={() => submit(true)}
                  >
                    Create anyway
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            submit(false);
          }}
        >
          <div>
            <label className={label} htmlFor="trader-name">
              Name *
            </label>
            <input
              id="trader-name"
              className={input}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              autoFocus
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={label} htmlFor="trader-phone">
                Phone
              </label>
              <input
                id="trader-phone"
                className={input}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="0300-1234567"
              />
            </div>
            <div>
              <label className={label} htmlFor="trader-city">
                City
              </label>
              <input
                id="trader-city"
                className={input}
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className={label} htmlFor="trader-address">
              Address
            </label>
            <input
              id="trader-address"
              className={input}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </div>
          <div>
            <label className={label} htmlFor="trader-notes">
              Notes
            </label>
            <textarea
              id="trader-notes"
              className={input}
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={btnSecondary} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className={btnPrimary} disabled={pending}>
              {pending ? "Saving..." : isEdit ? "Save changes" : "Register trader"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
