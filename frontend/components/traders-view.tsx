"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { listTraders } from "@/lib/api/traders";
import { TraderPaymentModal } from "./trader-payment-modal";
import type { BillDirection, Trader } from "@/lib/api/types";
import { formatPKR } from "@/lib/format";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { Bi } from "@/lib/i18n/bi";
import { TraderFormModal } from "./trader-form-modal";
import { btnGhost, btnPrimary, btnSecondary, card, input } from "./ui";

const PAGE_SIZE = 20;
const rowLayout = "items-center gap-x-3 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,1.4fr)_1fr_1fr_minmax(14rem,1.4fr)]";

function Money({ value }: { value: string }) {
  return <bdi dir="ltr" className="break-all text-sm font-semibold tabular-nums">
    {formatPKR(value).replace("PKR ", "")}
  </bdi>;
}

export function TradersView() {

  const [payment, setPayment] = useState<{ trader: Trader; direction: BillDirection } | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Trader | null>(null);

  const debounced = useDebouncedValue(search, 300);
  const term = debounced.trim();

  const { data, isPending, isError } = useQuery({
    queryKey: ["traders", "list", { term, page }],
    queryFn: () =>
      listTraders({ search: term, page, limit: PAGE_SIZE }),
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
    <div dir="rtl" lang="ur" className="space-y-3 text-right">
      <div className="flex items-center justify-between gap-3">
        <h1 className="flex items-center gap-3 text-xl font-bold">
          بیوپاری
          <span className="rounded-full border bg-surface px-2.5 py-0.5 text-sm font-medium tabular-nums text-text-secondary">
            {total}
          </span>
        </h1>
        <button type="button" className={btnPrimary} onClick={openCreate}>
          <span aria-hidden="true">＋</span> نیا بیوپاری
        </button>
      </div>

      <section className={card}>
        <div className="border-b p-3">
          <input type="search" className={input + " sm:max-w-sm"}
            aria-label="بیوپاری تلاش کریں" placeholder="نام، مارکہ یا کوڈ سے تلاش کریں"
            value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <div className={rowLayout + " hidden bg-surface-muted text-sm font-semibold text-text-secondary md:grid"}>
          <span>بیوپاری</span><span>کل جمع (روپے)</span><span>خالص بقایا (روپے)</span><span>لین دین</span>
        </div>
        {isPending ? <p className="p-5"><Bi k="state.loading" /></p>
          : isError ? <p className="p-5 text-danger" role="alert">بیوپاریوں کی فہرست نہیں کھل سکی۔</p>
          : !data?.data.length ? <p className="p-5 text-text-secondary">کوئی بیوپاری نہیں ملا۔</p>
          : <ul className="divide-y">
              {data.data.map(trader => {
                const balance = Number(trader.current_balance);
                const receive = Number(trader.receivable) > 0;
                const pay = Number(trader.payable) > 0;
                return (
                  <li key={trader.id} className={rowLayout + " grid grid-cols-2 hover:bg-surface-muted"}>
                    <div className="col-span-2 min-w-0 md:col-span-1">
                      <Link href={`/traders/${trader.id}/ledger`} className="break-words font-bold hover:underline">
                        <bdi>{trader.name}</bdi>
                      </Link>
                      <div className="flex flex-wrap items-center gap-2 text-sm text-text-secondary">
                        <bdi className="font-mono text-xs">{trader.trader_code}</bdi>
                        {trader.marka && <bdi>{trader.marka}</bdi>}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm text-text-secondary md:hidden">کل جمع (روپے)</div>
                      <Money value={trader.credit_amount} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm text-text-secondary md:hidden">خالص بقایا (روپے)</div>
                      <Money value={trader.current_balance.replace(/^-/, "")} />
                      <div className={balance < 0 ? "text-sm text-emerald-800 dark:text-emerald-300"
                        : balance > 0 ? "text-sm text-amber-800 dark:text-amber-300" : "text-sm text-text-secondary"}>
                        {balance < 0 ? "وصول کرنے ہیں" : balance > 0 ? "ادا کرنے ہیں"
                          : receive || pay ? "دونوں طرف بقایا" : "حساب برابر"}
                      </div>
                    </div>
                    <div className="col-span-2 flex flex-wrap items-center gap-1.5 md:col-span-1">
                      {receive && <button className={btnPrimary} type="button"
                        onClick={() => setPayment({ trader, direction: "receivable_from_trader" })}>
                        وصولی
                      </button>}
                      {pay && <button className={btnSecondary} type="button"
                        onClick={() => setPayment({ trader, direction: "payable_to_trader" })}>
                        ادائیگی
                      </button>}
                      <Link href={`/traders/${trader.id}/ledger`} className={btnSecondary}>کھاتہ</Link>
                      <button type="button" className={btnGhost} onClick={() => openEdit(trader)}>ترمیم</button>
                    </div>
                  </li>
                );
              })}
            </ul>}
        {totalPages > 1 && <div className="flex items-center justify-between border-t p-3 text-sm">
          <span>صفحہ {page} از {totalPages}</span>
          <div className="flex gap-2">
            <button type="button" className={btnSecondary} disabled={page <= 1}
              onClick={() => setPage(p => p - 1)}>پچھلا</button>
            <button type="button" className={btnSecondary} disabled={page >= totalPages}
              onClick={() => setPage(p => p + 1)}>اگلا</button>
          </div>
        </div>}
      </section>

      {payment && <TraderPaymentModal {...payment} onClose={() => setPayment(null)} />}
      <TraderFormModal open={modalOpen} trader={editing} onClose={() => setModalOpen(false)} onSaved={() => {}} />
    </div>
  );
}
