"use client";

import { displayDecimal } from "@/lib/format";
import { ledgerName } from "@/lib/i18n/bi";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createDeductionType,
  listAccounts,
  listDeductionTypes,
  updateDeductionType,
} from "@/lib/api/deductions";
import { ApiError } from "@/lib/api/client";
import type { Account, BillDirection, DeductionType } from "@/lib/api/types";
import { Bi, biText } from "@/lib/i18n/bi";
import { Modal } from "./modal";
import { FormField, PageHeader, Pill, TableMessage } from "./primitives";
import {
  btnGhost,
  btnPrimary,
  btnSecondary,
  card,
  input,
} from "./ui";

type FormState = {
  name: string;
  direction: BillDirection;
  accountId: string;
  value: string;
};

const EMPTY: FormState = {
  name: "",
  direction: "payable_to_trader",
  accountId: "",
  value: "",
};

export function DeductionTypesView() {
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DeductionType | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [error, setError] = useState<string | null>(null);

  const { data, isPending, isError } = useQuery({
    queryKey: ["deduction-types"],
    queryFn: () => listDeductionTypes(),
  });

  const { data: accounts } = useQuery({
    queryKey: ["accounts"],
    queryFn: listAccounts,
  });

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        name: form.name.trim(),
        account_id: form.accountId,
        default_calc_method: "fixed" as const,
        default_value: form.value.trim() || null,
      };
      if (editing) {
        return updateDeductionType(editing.id, payload);
      }
      return createDeductionType({ ...payload, direction: form.direction });
    },
    onSuccess: () => {
      setModalOpen(false);
      setEditing(null);
      setError(null);
      queryClient.invalidateQueries({ queryKey: ["deduction-types"] });
    },
    onError: (err) =>
      setError(err instanceof ApiError ? err.message : "محفوظ نہیں ہو سکا"),
  });

  const toggle = useMutation({
    mutationFn: (type: DeductionType) =>
      updateDeductionType(type.id, { is_active: !type.is_active }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["deduction-types"] }),
  });

  function openCreate() {
    setEditing(null);
    setForm({ ...EMPTY, accountId: accounts?.[0]?.id ?? "" });
    setError(null);
    setModalOpen(true);
  }

  function openEdit(type: DeductionType) {
    setEditing(type);
    setForm({
      name: type.name,
      direction: type.direction,
      accountId: type.account_id,
      value: displayDecimal(type.default_value),
    });
    setError(null);
    setModalOpen(true);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={biText("screen.deductionTypes")}
        description={biText("screen.configureTheExpensesAndDeductionsThatCanBeAppliedToBill")}
        actions={
          <button type="button" className={btnPrimary} onClick={openCreate}>
            {biText("screen.addDeductionType")}
          </button>
        }
      />

      <section className={card}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                <th className="px-3 py-2 font-medium">نام</th>
                <th className="px-3 py-2 font-medium">{biText("billpage.direction")}</th>
                <th className="px-3 py-2 font-medium">{biText("billpage.account")}</th>
                <th className="px-3 py-2 font-medium">{biText("screen.fixedValue")}</th>
                <th className="px-3 py-2 font-medium">{biText("billpage.status")}</th>
                <th className="px-3 py-2 text-right font-medium">{biText("billpage.actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {isPending && <TableMessage colSpan={6}>{biText("screen.loadingDeductionTypes")}</TableMessage>}
              {isError && (
                <TableMessage colSpan={6} tone="danger">
                  {biText("screen.couldNotLoadDeductionTypes")}
                </TableMessage>
              )}
              {data?.length === 0 && (
                <TableMessage colSpan={6}>{biText("screen.noDeductionTypesYet")}</TableMessage>
              )}
              {data?.map((type) => (
                <tr key={type.id}>
                  <td className="px-3 py-2 font-medium">{ledgerName(type.name)}</td>
                  <td className="px-3 py-2 text-zinc-600 dark:text-zinc-300">
                    {type.direction === "payable_to_trader"
                      ? <Bi k="amount.payable" />
                      : <Bi k="amount.receivable" />}
                  </td>
                  <td className="px-3 py-2 text-zinc-600 dark:text-zinc-300">
                    <span className="font-mono text-xs">{type.account_code}</span>{" "}
                    {ledgerName(type.account_name)}
                  </td>
                  <td className="px-3 py-2 text-zinc-600 dark:text-zinc-300">
                    {displayDecimal(type.default_value) || "مقررہ"}
                  </td>
                  <td className="px-3 py-2">
                    <Pill tone={type.is_active ? "success" : "muted"}>
                      {type.is_active ? "فعال" : "غیر فعال"}
                    </Pill>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <button
                      type="button"
                      className={btnGhost}
                      onClick={() => openEdit(type)}
                    >
                      {biText("billpage.edit")}
                    </button>
                    <button
                      type="button"
                      className={btnGhost}
                      disabled={toggle.isPending}
                      onClick={() => toggle.mutate(type)}
                    >
                      {type.is_active ? "غیر فعال کریں" : "فعال کریں"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        open={modalOpen}
        title={editing ? biText("screen.editDeduction") : biText("screen.addDeductionType")}
        onClose={() => {
          if (!save.isPending) setModalOpen(false);
        }}
        bodyClassName="space-y-3"
        footer={
          <>
            <button
              type="button"
              className={btnSecondary}
              onClick={() => setModalOpen(false)}
              disabled={save.isPending}
            >
              <Bi k="action.cancel" layout="stacked" />
            </button>
            <button
              type="button"
              className={btnPrimary}
              disabled={save.isPending || !form.name.trim() || !form.accountId}
              onClick={() => save.mutate()}
            >
              {save.isPending ? <Bi k="state.loading" layout="stacked" /> : <Bi k="action.save" layout="stacked" />}
            </button>
          </>
        }
      >
        <FormField label="Name" htmlFor="dt-name">
          <input
            id="dt-name"
            className={input}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </FormField>
        <FormField label={biText("billpage.direction")} htmlFor="dt-direction">
          <select
            id="dt-direction"
            className={input}
            value={form.direction}
            disabled={Boolean(editing)}
            onChange={(e) =>
              setForm({
                ...form,
                direction: e.target.value as BillDirection,
              })
            }
          >
            <option value="payable_to_trader">{biText("amount.payable")}</option>
            <option value="receivable_from_trader">
              {biText("amount.receivable")}
            </option>
          </select>
        </FormField>
        <FormField label={biText("billpage.account")} htmlFor="dt-account">
          <select
            id="dt-account"
            className={input}
            value={form.accountId}
            onChange={(e) => setForm({ ...form, accountId: e.target.value })}
          >
            <option value="">{biText("ledgerpage.selectAccountPlaceholder")}</option>
            {(accounts ?? []).map((account: Account) => (
              <option key={account.id} value={account.id}>
                {account.code} - {ledgerName(account.name)}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label={biText("screen.defaultFixedValue")} htmlFor="dt-value">
          <input
            id="dt-value"
            className={`${input} text-right tabular-nums`}
            inputMode="decimal"
            value={form.value}
            onChange={(e) => setForm({ ...form, value: e.target.value })}
          />
        </FormField>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </Modal>
    </div>
  );
}
