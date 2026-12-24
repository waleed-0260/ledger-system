"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createPurchaser, getBuyerSummary, listPurchasers, deactivatePurchaser, reactivatePurchaser, updatePurchaser, type BuyerInput, type Purchaser } from "@/lib/api/purchasers";
import { ApiError } from "@/lib/api/client";
import { formatPKR } from "@/lib/format";
import { tBuyer } from "@/lib/i18n/buyers";
import { Bi, biText } from "@/lib/i18n/bi";
import { btnDanger, btnPrimary, btnSecondary, card, input } from "./ui";
import { FormField, PageHeader, Pill, TableMessage } from "./primitives";
import { Pagination } from "./pagination";
import { Modal } from "./modal";
import { PurchaserRecoveryModal } from "./purchaser-recovery-modal";

const PAGE_SIZE = 20;
const emptyForm = (): BuyerInput => ({ name: "", phone: "", address: "", default_payment_type: "credit", opening_balance: "0", opening_credit: "0", notes: "", confirm_duplicate: false });

export function PurchasersView() {
  const qc = useQueryClient();
  const t = (k: Parameters<typeof tBuyer>[0]) => tBuyer(k);
  const [search, setSearch] = useState("");
  const [type, setType] = useState<"all" | "cash" | "credit" | "bank">("all");
  const [active, setActive] = useState<"all" | "active" | "inactive">("all");
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Purchaser | null>(null);
  const [form, setForm] = useState<BuyerInput>(emptyForm());
  const [duplicates, setDuplicates] = useState<Purchaser[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Purchaser | null>(null);
  const [recovering, setRecovering] = useState<Purchaser | null>(null);

  const summary = useQuery({ queryKey: ["buyers-summary"], queryFn: getBuyerSummary });
  const query = useQuery({
    queryKey: ["purchasers", search, type, active, page],
    queryFn: () => listPurchasers({ search: search || undefined, type, active, offset: (page - 1) * PAGE_SIZE, limit: PAGE_SIZE }),
  });

  function closeForm() { setFormOpen(false); setEditing(null); setForm(emptyForm()); setDuplicates([]); setError(null); }
  function openCreate() { setEditing(null); setForm(emptyForm()); setDuplicates([]); setError(null); setFormOpen(true); }
  function openEdit(p: Purchaser) {
    setEditing(p);
    setForm({ name: p.name, phone: p.phone ?? "", address: p.address ?? "", default_payment_type: p.default_payment_type ?? "credit", opening_balance: "", opening_credit: "", notes: p.notes ?? "", confirm_duplicate: false });
    setDuplicates([]); setError(null); setFormOpen(true);
  }

  const save = useMutation({
    mutationFn: async (confirmDuplicate: boolean) => {
      const payload = { ...form, name: form.name.trim(), phone: form.phone || null, address: form.address || null, notes: form.notes || null, opening_balance: form.opening_balance || "0", confirm_duplicate: confirmDuplicate };
      if (editing) return updatePurchaser(editing.id, { name: payload.name, phone: payload.phone, address: payload.address, default_payment_type: payload.default_payment_type, notes: payload.notes, debit: payload.opening_balance, credit: payload.opening_credit || "0" });
      return createPurchaser(payload);
    },
    onSuccess: (res: any) => {
      if (res?.duplicate_warning) { setDuplicates(res.matches ?? []); setForm((f) => ({ ...f, confirm_duplicate: true })); return; }
      closeForm();
      qc.invalidateQueries({ queryKey: ["purchasers"] });
      qc.invalidateQueries({ queryKey: ["buyers-summary"] });
      if (editing) qc.invalidateQueries({ queryKey: ["purchaser-statement", editing.id] });
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "خریدار محفوظ نہیں ہو سکا"),
  });

  const toggleActive = useMutation({
    mutationFn: (p: Purchaser) => (p.is_active ? deactivatePurchaser(p.id) : reactivatePurchaser(p.id)),
    onSuccess: () => { setConfirming(null); qc.invalidateQueries({ queryKey: ["purchasers"] }); qc.invalidateQueries({ queryKey: ["buyers-summary"] }); },
    onError: (e) => setError(e instanceof ApiError ? e.message : "تبدیلی محفوظ نہیں ہو سکی"),
  });

  const totalPages = Math.max(1, Math.ceil((query.data?.total ?? 0) / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <PageHeader title={<Bi k="purchaser.plural" />} description={t("description")} actions={<button type="button" className={btnPrimary} onClick={openCreate}><Bi k="purchaser.add" layout="stacked" /></button>} />

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { key: "total", label: <Bi k="common.total" />, value: summary.data?.total ?? 0 },
          { key: "active", label: t("activeCount"), value: summary.data?.active ?? 0 },
          { key: "cash", label: t("cashDefault"), value: summary.data?.cash_default_count ?? 0 },
          { key: "credit", label: t("creditDefault"), value: summary.data?.credit_default_count ?? 0 },
          { key: "receivable", label: <Bi k="amount.receivable" />, value: formatPKR(summary.data?.total_receivable ?? summary.data?.totalOutstanding ?? "0") },
        ].map((item) => (
          <div key={item.key} className={`${card} p-4`}>
            <div className="text-xs uppercase tracking-wide text-zinc-500">{item.label}</div>
            <div className="mt-2 text-xl font-semibold">{item.value}</div>
          </div>
        ))}
      </section>

      <section className={`${card} p-4 print:hidden`}>
        <div className="grid gap-3 sm:grid-cols-4">
          <FormField label={<Bi k="purchaser.name" />} htmlFor="buyer-search">
            <input id="buyer-search" className={input} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder={t("searchPlaceholder")} />
          </FormField>
          <FormField label={t("type")} htmlFor="buyer-type">
            <select id="buyer-type" className={input} value={type} onChange={(e) => { setType(e.target.value as any); setPage(1); }}>
              <option value="all">{biText("common.all")}</option><option value="cash">{biText("purchaser.cash")}</option><option value="credit">{biText("purchaser.credit")}</option>
            </select>
          </FormField>
          <FormField label={t("status")} htmlFor="buyer-active">
            <select id="buyer-active" className={input} value={active} onChange={(e) => { setActive(e.target.value as any); setPage(1); }}>
              <option value="all">{biText("common.all")}</option><option value="active">{t("active")}</option><option value="inactive">{t("inactive")}</option>
            </select>
          </FormField>
        </div>
      </section>

      <section className={card}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-xs uppercase text-zinc-500">
              <th className="px-3 py-2"><Bi k="purchaser.id" layout="stacked" /></th><th className="px-3 py-2"><Bi k="purchaser.name" layout="stacked" /></th><th className="px-3 py-2"><Bi k="purchaser.recoverPayment" layout="stacked" /></th><th className="px-3 py-2"><Bi k="pay.totalReceived" layout="stacked" /></th><th className="px-3 py-2"><Bi k="purchaser.balance" layout="stacked" /></th><th className="px-3 py-2">{t("status")}</th><th className="px-3 py-2"><Bi k="purchaser.edit" layout="stacked" /></th>
            </tr></thead>
            <tbody>
              {query.data?.rows.map((p) => (
                <tr key={p.id} className="border-b">
                  <td className="px-3 py-2">{p.buyer_number ?? p.code}</td>
                  <td className="px-3 py-2"><Link className="font-medium text-emerald-700 underline" href={`/purchasers/${p.id}`}>{p.name}</Link></td>
                  <td className="px-3 py-2"><button type="button" className={btnSecondary} onClick={() => setRecovering(p)}><Bi k="purchaser.recoverPayment" layout="stacked" /></button></td>
                  <td className="px-3 py-2 tabular-nums">{formatPKR(p.total_received ?? "0")}</td>
                  <td className="px-3 py-2 font-semibold">{formatPKR(p.balance ?? "0")}</td>
                  <td className="px-3 py-2"><Pill tone={p.is_active ? "success" : "muted"}>{p.is_active ? t("active") : t("inactive")}</Pill></td>
                  <td className="px-3 py-2"><div className="flex flex-wrap gap-2">
                    <Link className={btnSecondary} href={`/purchasers/${p.id}`}><Bi k="purchaser.details" layout="stacked" /></Link>
                    <button type="button" className={btnSecondary} onClick={() => openEdit(p)}><Bi k="purchaser.edit" layout="stacked" /></button>
                    <button type="button" className={btnDanger} onClick={() => { setError(null); setConfirming(p); }}>{p.is_active ? t("deactivate") : t("reactivate")}</button>
                  </div></td>
                </tr>
              ))}
              {(query.data?.rows.length ?? 0) === 0 && <TableMessage colSpan={7}><Bi k="state.noRecords" /></TableMessage>}
            </tbody>
          </table>
        </div>
        <Pagination page={page} totalPages={totalPages} total={query.data?.total ?? 0} onPageChange={setPage} />
      </section>

      <Modal open={formOpen} title={editing ? <Bi k="purchaser.edit" /> : <Bi k="purchaser.add" />} ariaLabel={editing ? biText("purchaser.edit") : biText("purchaser.add")} onClose={closeForm} footer={<>
        <button type="button" className={btnSecondary} onClick={closeForm}><Bi k="action.cancel" layout="stacked" /></button>
        {duplicates.length > 0 && !editing && <button type="button" className={btnSecondary} onClick={() => save.mutate(true)}>{t("createAnyway")}</button>}
        <button type="submit" form="buyer-form" className={btnPrimary} disabled={!form.name.trim() || save.isPending}>{save.isPending ? <Bi k="state.loading" layout="stacked" /> : <Bi k="action.save" layout="stacked" />}</button>
      </>}>
        {error && <div className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        {duplicates.length > 0 && <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <div className="font-medium">{t("duplicateWarning")}</div>
          <ul className="mt-1 list-disc pl-5">{duplicates.map((d) => <li key={d.id}>{d.buyer_number ?? d.code} - {d.name} ({d.phone ?? "-"})</li>)}</ul>
        </div>}
        <form id="buyer-form" className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => {
          e.preventDefault();
          if (Number(form.opening_balance ?? 0) > 0 && Number(form.opening_credit ?? 0) > 0) {
            setError(t("debitCreditExclusive"));
            return;
          }
          setError(null);
          save.mutate(form.confirm_duplicate ?? false);
        }}>
          <FormField label={<Bi k="purchaser.name" />} htmlFor="buyer-name"><input id="buyer-name" className={input} value={form.name} onChange={(e) => { setDuplicates([]); setForm({ ...form, name: e.target.value, confirm_duplicate: false }); }} /></FormField>
          <FormField label={<Bi k="purchaser.phone" />} htmlFor="buyer-phone"><input id="buyer-phone" className={input} value={form.phone ?? ""} onChange={(e) => { setDuplicates([]); setForm({ ...form, phone: e.target.value, confirm_duplicate: false }); }} /></FormField>
          <FormField label={<Bi k="purchaser.address" />} htmlFor="buyer-address"><input id="buyer-address" className={input} value={form.address ?? ""} onChange={(e) => setForm({ ...form, address: e.target.value })} /></FormField>
          <FormField label={t("defaultPaymentType")} htmlFor="buyer-type-input">
            <select id="buyer-type-input" className={input} value={form.default_payment_type} onChange={(e) => setForm({ ...form, default_payment_type: e.target.value as "cash" | "credit" })}>
              <option value="credit">{biText("purchaser.credit")}</option><option value="cash">{biText("purchaser.cash")}</option>
            </select>
          </FormField>
          <FormField label={editing ? t("debit") : t("openingDebit")} htmlFor="buyer-opening-debit" hint={editing ? t("adjustmentHint") : undefined}>
            <input id="buyer-opening-debit" type="number" min="0" step="0.01" className={input} value={form.opening_balance ?? ""} onChange={(e) => setForm({ ...form, opening_balance: e.target.value })} />
          </FormField>
          <FormField label={editing ? t("creditAdjustment") : t("openingCredit")} htmlFor="buyer-opening-credit">
            <input id="buyer-opening-credit" type="number" min="0" step="0.01" className={input} value={form.opening_credit ?? ""} onChange={(e) => setForm({ ...form, opening_credit: e.target.value })} />
          </FormField>
          <FormField label={<Bi k="common.notes" />} htmlFor="buyer-notes" className="sm:col-span-2"><input id="buyer-notes" className={input} value={form.notes ?? ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></FormField>
        </form>
      </Modal>

      <Modal open={!!confirming} title={confirming?.is_active ? t("deactivateTitle") : t("reactivateTitle")} onClose={() => setConfirming(null)} footer={<>
        <button type="button" className={btnSecondary} onClick={() => setConfirming(null)}><Bi k="action.cancel" layout="stacked" /></button>
        <button type="button" className={btnDanger} disabled={toggleActive.isPending} onClick={() => confirming && toggleActive.mutate(confirming)}>{confirming?.is_active ? t("deactivate") : t("reactivate")}</button>
      </>}>
        {error && <div className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <p className="text-sm text-zinc-700">{confirming?.is_active ? t("deactivateConfirm") : t("reactivateConfirm")}</p>
        {confirming?.is_active && <p className="mt-2 text-xs text-zinc-500">{t("deactivateBlocked")}</p>}
      </Modal>

      {recovering && <PurchaserRecoveryModal
        key={recovering.id}
        purchaserId={recovering.id}
        purchaserName={recovering.name}
        balance={recovering.balance ?? "0"}
        onClose={() => setRecovering(null)}
      />}
    </div>
  );
}
