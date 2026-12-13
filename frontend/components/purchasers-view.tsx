"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createPurchaser, listPurchasers } from "@/lib/api/purchasers";
import { formatPKR } from "@/lib/format";
import { btnPrimary, card, input } from "./ui";
import { FormField, PageHeader, TableMessage } from "./primitives";
import { Pagination } from "./pagination";

const PAGE_SIZE = 20;

export function PurchasersView() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");

  const query = useQuery({
    queryKey: ["purchasers", search, page],
    queryFn: () => listPurchasers({ search: search || undefined, page, limit: PAGE_SIZE }),
  });
  const create = useMutation({
    mutationFn: createPurchaser,
    onSuccess: () => {
      setName("");
      setPhone("");
      setAddress("");
      queryClient.invalidateQueries({ queryKey: ["purchasers"] });
    },
  });
  const totalPages = Math.max(1, Math.ceil((query.data?.total ?? 0) / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <PageHeader title="Purchasers / خریدار کھاتہ" description="Buyer balances and receipts." />
      <section className={`${card} p-4 print:hidden`}>
        <div className="grid gap-3 sm:grid-cols-3">
          <FormField label="Name / نام" htmlFor="purchaser-name">
            <input id="purchaser-name" className={input} value={name} onChange={(e) => setName(e.target.value)} />
          </FormField>
          <FormField label="Phone" htmlFor="purchaser-phone">
            <input id="purchaser-phone" className={input} value={phone} onChange={(e) => setPhone(e.target.value)} />
          </FormField>
          <FormField label="Address" htmlFor="purchaser-address">
            <input id="purchaser-address" className={input} value={address} onChange={(e) => setAddress(e.target.value)} />
          </FormField>
        </div>
        <button
          type="button"
          className={`${btnPrimary} mt-3`}
          disabled={!name.trim() || create.isPending}
          onClick={() => create.mutate({ name: name.trim(), phone: phone || null, address: address || null, is_active: true })}
        >
          Add purchaser
        </button>
      </section>

      <section className={`${card} p-4 print:hidden`}>
        <FormField label="Search" htmlFor="purchaser-search">
          <input id="purchaser-search" className={input} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Name, code or phone" />
        </FormField>
      </section>

      <section className={card}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-zinc-500">
                <th className="px-3 py-2">Code</th>
                <th className="px-3 py-2">Name</th>
                <th className="px-3 py-2">Phone</th>
                <th className="px-3 py-2">Buyer owes us</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {query.data?.rows.map((purchaser) => (
                <tr key={purchaser.id} className="border-b">
                  <td className="px-3 py-2">{purchaser.code}</td>
                  <td className="px-3 py-2">
                    <Link className="font-medium text-emerald-700 underline" href={`/ledgers/purchasers/${purchaser.id}`}>
                      {purchaser.name}
                    </Link>
                  </td>
                  <td className="px-3 py-2">{purchaser.phone ?? "-"}</td>
                  <td className="px-3 py-2 font-semibold">{formatPKR(purchaser.balance ?? "0")}</td>
                  <td className="px-3 py-2">{purchaser.is_active ? "Active" : "Inactive"}</td>
                </tr>
              ))}
              {(query.data?.rows.length ?? 0) === 0 && <TableMessage colSpan={5}>No purchasers found.</TableMessage>}
            </tbody>
          </table>
        </div>
        <Pagination page={page} totalPages={totalPages} total={query.data?.total ?? 0} onPageChange={setPage} />
      </section>
    </div>
  );
}
