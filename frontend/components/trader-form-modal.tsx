"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/client";
import { createTrader, updateTrader } from "@/lib/api/traders";
import type { Trader, TraderSummary } from "@/lib/api/types";
import { Bi, biText } from "@/lib/i18n/bi";
import { Modal } from "./modal";
import { FormField } from "./primitives";
import { btnPrimary, btnSecondary, input } from "./ui";

type Props = {
  open: boolean;
  onClose: () => void;
  onSaved: (trader: TraderSummary) => void;
  trader?: Trader | null;
};

type DialogProps = Omit<Props, "open">;

type FormState = {
  name: string;
  marka: string;
  phone: string;
  city: string;
  address: string;
  notes: string;
};

const EMPTY: FormState = {
  name: "",
  marka: "",
  phone: "",
  city: "",
  address: "",
  notes: "",
};

function initialForm(trader?: Trader | null): FormState {
  if (!trader) return EMPTY;
  return {
    name: trader.name,
    marka: trader.marka ?? "",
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
  const [active, setActive] = useState(trader?.is_active ?? true);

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
        ...(active !== trader?.is_active ? { is_active: active } : {}),
        marka: rest.marka || null,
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
    marka: form.marka.trim() || null,
    phone: form.phone.trim() || null,
    city: form.city.trim() || null,
    address: form.address.trim() || null,
    notes: form.notes.trim() || null,
  });

  async function submit(allowDuplicate = false) {
    setError(null);
    if (!form.name.trim()) {
      setError("نام ضروری ہے");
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
          setError("اس فون نمبر سے بیوپاری پہلے ہی درج ہے۔");
        } else {
          setError(err.message);
        }
      } else {
        setError("خرابی پیش آئی");
      }
    }
  }

  const pending = create.isPending || update.isPending;

  return (
    <Modal
      open
      title={isEdit ? <Bi k="trader.edit" /> : <Bi k="trader.add" />}
      ariaLabel={isEdit ? biText("trader.edit") : biText("trader.add")}
      onClose={onClose}
      footer={
        <>
          {isEdit && <label className="me-auto flex items-center gap-2 text-sm">
            <input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} /> فعال
          </label>}
          <button type="button" className={btnSecondary} onClick={onClose}>
            <Bi k="action.cancel" layout="stacked" />
          </button>
          <button
            type="submit"
            form="trader-form"
            className={btnPrimary}
            disabled={pending}
          >
            {pending ? (
              <Bi k="state.loading" layout="stacked" />
            ) : isEdit ? (
              <Bi k="action.saveChanges" layout="stacked" />
            ) : (
              <Bi k="trader.add" layout="stacked" />
            )}
          </button>
        </>
      }
    >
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
                  {biText("screen.useExisting")}
                </button>
                <button
                  type="button"
                  className={btnPrimary}
                  disabled={pending}
                  onClick={() => submit(true)}
                >
                  {biText("screen.createAnyway")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <form
        id="trader-form"
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          submit(false);
        }}
      >
        <FormField label={<><Bi k="trader.name" /> *</>} htmlFor="trader-name">
          <input
            id="trader-name"
            className={input}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            autoFocus
            required
          />
        </FormField>
        <FormField label={<Bi k="trader.marka" />} htmlFor="trader-marka">
          <input
            id="trader-marka"
            className={input}
            value={form.marka}
            onChange={(e) => setForm({ ...form, marka: e.target.value })}
            placeholder="اسلم ٹریڈرز"
          />
        </FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField label={<Bi k="trader.phone" />} htmlFor="trader-phone">
            <input
              id="trader-phone"
              className={input}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="0300-1234567"
            />
          </FormField>
          <FormField label={biText("screen.city")} htmlFor="trader-city">
            <input
              id="trader-city"
              className={input}
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
          </FormField>
        </div>
        <FormField label={<Bi k="trader.address" />} htmlFor="trader-address">
          <input
            id="trader-address"
            className={input}
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
        </FormField>
        <FormField label={<Bi k="common.notes" />} htmlFor="trader-notes">
          <textarea
            id="trader-notes"
            className={input}
            rows={2}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
        </FormField>
      </form>
    </Modal>
  );
}
