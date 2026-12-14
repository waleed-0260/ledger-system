"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createStockProduct,
  getStockSettings,
  listStockProducts,
  listStockUnits,
  updateStockSettings,
} from "@/lib/api/stock";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { btnPrimary, btnSecondary, card, input } from "./ui";
import { FormField, PageHeader, Pill, TableMessage } from "./primitives";
import { Pagination } from "./pagination";

const PAGE_SIZE = 20;

function ProductSetupForm() {
  const queryClient = useQueryClient();
  const units = useQuery({
    queryKey: ["stock-units"],
    queryFn: listStockUnits,
  });
  const [code, setCode] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [nameUr, setNameUr] = useState("");
  const [category, setCategory] = useState("");
  const [unitId, setUnitId] = useState("");
  const [currentStock, setCurrentStock] = useState("0");
  const [threshold, setThreshold] = useState("");
  const create = useMutation({
    mutationFn: createStockProduct,
    onSuccess: () => {
      setCode("");
      setNameEn("");
      setNameUr("");
      setCategory("");
      setUnitId("");
      setCurrentStock("0");
      setThreshold("");
      queryClient.invalidateQueries({ queryKey: ["stock-products"] });
    },
  });

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    create.mutate({
      ...(code.trim() ? { code: code.trim() } : {}),
      name_en: nameEn.trim(),
      ...(nameUr.trim() ? { name_ur: nameUr.trim() } : {}),
      ...(category.trim() ? { category: category.trim() } : {}),
      default_unit_id: unitId,
      current_stock: currentStock.trim() || "0",
      ...(threshold.trim() ? { low_stock_threshold: threshold.trim() } : {}),
    });
  }

  return (
    <section className={`${card} p-4`}>
      <h2 className="text-sm font-semibold">Set up a stock product</h2>
      <form className="mt-3 space-y-3" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <FormField label="Product code">
            <input className={input} value={code} onChange={(event) => setCode(event.target.value)} />
          </FormField>
          <FormField label="English name">
            <input className={input} required value={nameEn} onChange={(event) => setNameEn(event.target.value)} />
          </FormField>
          <FormField label="Urdu name">
            <input className={input} value={nameUr} onChange={(event) => setNameUr(event.target.value)} />
          </FormField>
          <FormField label="Category">
            <input className={input} value={category} onChange={(event) => setCategory(event.target.value)} />
          </FormField>
          <FormField label="Default unit">
            <select
              className={input}
              required
              value={unitId}
              onChange={(event) => setUnitId(event.target.value)}
              disabled={units.isPending || !units.data?.length}
            >
              <option value="">Select unit</option>
              {units.data?.map((unit) => (
                <option key={unit.id} value={unit.id}>{unit.code} — {unit.name}</option>
              ))}
            </select>
            {units.isError && <p className="mt-1 text-xs text-red-600">Could not load units.</p>}
          </FormField>
          <FormField label="Current stock">
            <input
              className={input}
              inputMode="decimal"
              min="0"
              type="number"
              step="0.001"
              value={currentStock}
              onChange={(event) => setCurrentStock(event.target.value)}
            />
            <p className="mt-1 text-xs text-zinc-500">Saved as the opening stock balance in the selected unit.</p>
          </FormField>
          <FormField label="Low-stock threshold">
            <input
              className={input}
              inputMode="decimal"
              min="0"
              type="number"
              step="0.001"
              value={threshold}
              onChange={(event) => setThreshold(event.target.value)}
            />
          </FormField>
        </div>
        {create.isError && <p className="text-sm text-red-600">{create.error.message || "Could not create product."}</p>}
        {create.isSuccess && <p className="text-sm text-emerald-700">Product created.</p>}
        <button className={btnPrimary} type="submit" disabled={create.isPending || units.isPending || !units.data?.length}>
          {create.isPending ? "Creating..." : "Add product"}
        </button>
      </form>
    </section>
  );
}

export function StockLedgerView() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [page, setPage] = useState(1);
  const products = useQuery({
    queryKey: ["stock-products", debouncedSearch, page],
    queryFn: () => listStockProducts({ search: debouncedSearch, page, limit: PAGE_SIZE }),
  });
  const settings = useQuery({
    queryKey: ["stock-settings"],
    queryFn: getStockSettings,
  });
  const settingsUpdate = useMutation({
    mutationFn: updateStockSettings,
    onSuccess: (result) => {
      queryClient.setQueryData(["stock-settings"], result);
    },
  });
  const totalPages = Math.max(1, Math.ceil((products.data?.total ?? 0) / PAGE_SIZE));

  return (
    <div className="space-y-4" dir="ltr">
      <PageHeader
        title="Stock ledger / اسٹاک کھاتہ"
        description="Product balances, stock settings, and per-trader allocation."
        actions={
          <Link className={btnSecondary} href="/receiving">Receive stock</Link>
        }
      />

      <section className={`${card} flex flex-wrap items-center justify-between gap-3 p-4`}>
        <div>
          <h2 className="text-sm font-semibold">Negative stock</h2>
          <p className="mt-1 text-xs text-zinc-500">Allow stock to go below zero when posting stock-out transactions.</p>
        </div>
        {settings.isPending ? (
          <span className="text-sm text-zinc-500">Loading setting...</span>
        ) : settings.isError ? (
          <span className="text-sm text-red-600">Could not load stock settings.</span>
        ) : (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={settings.data.allow_negative_stock}
              disabled={settingsUpdate.isPending}
              onChange={(event) => settingsUpdate.mutate({ allow_negative_stock: event.target.checked })}
            />
            {settingsUpdate.isPending ? "Saving..." : settings.data.allow_negative_stock ? "Allowed" : "Blocked"}
          </label>
        )}
        {settingsUpdate.isError && <p className="w-full text-sm text-red-600">{settingsUpdate.error.message || "Could not update setting."}</p>}
      </section>

      <ProductSetupForm />

      <section className={`${card} p-4`}>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Products</h2>
            <p className="mt-1 text-xs text-zinc-500">Click a product to view its ledger.</p>
          </div>
          <FormField label="Search products">
            <input
              className={input}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Code or name"
            />
          </FormField>
        </div>
        {products.isError && <p className="mb-3 text-sm text-red-600">Could not load stock products: {products.error.message}</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-zinc-500">
                <th className="px-3 py-2">Product</th>
                <th className="px-3 py-2">Category</th>
                <th className="px-3 py-2 text-right">Current stock</th>
                <th className="px-3 py-2">Trader breakdown</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {products.isPending ? (
                <TableMessage colSpan={5}>Loading products...</TableMessage>
              ) : products.isError ? (
                <TableMessage colSpan={5} tone="danger">Stock products are unavailable.</TableMessage>
              ) : products.data.rows.length === 0 ? (
                <TableMessage colSpan={5}>No stock products found.</TableMessage>
              ) : products.data.rows.map((product) => {
                const current = Number(product.current_stock);
                const isZero = current <= 0;
                const isLow = !isZero && product.low_stock_threshold !== null &&
                  current <= Number(product.low_stock_threshold);
                return (
                  <tr
                    key={product.id}
                    className={`border-b last:border-0 ${isZero ? "bg-red-50/70 dark:bg-red-950/20" : isLow ? "bg-amber-50/70 dark:bg-amber-950/20" : ""}`}
                  >
                    <td className="px-3 py-2">
                      <Link className="font-medium text-emerald-700 hover:underline dark:text-emerald-400" href={`/ledgers/stock/${encodeURIComponent(product.id)}`}>
                        {product.name_en}
                      </Link>
                      {product.name_ur && <p className="text-xs text-zinc-500" dir="rtl">{product.name_ur}</p>}
                      <p className="text-xs text-zinc-500">{product.code} · {product.unit_name}</p>
                    </td>
                    <td className="px-3 py-2">{product.category || "—"}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{product.current_stock} {product.unit_code}</td>
                    <td className="px-3 py-2">
                      <ul className="space-y-0.5 text-xs">
                        {product.trader_breakdown.map((allocation, index) => (
                          <li key={`${allocation.trader_id ?? "unallocated"}-${index}`}>
                            {allocation.trader_name}: <span className="tabular-nums">{allocation.quantity}</span>
                          </li>
                        ))}
                        {Number(product.unallocated_stock) !== 0 && (
                          <li className="text-zinc-500">Unallocated: <span className="tabular-nums">{product.unallocated_stock}</span></li>
                        )}
                        {product.trader_breakdown.length === 0 && Number(product.unallocated_stock) === 0 && (
                          <li className="text-zinc-500">No trader allocation</li>
                        )}
                      </ul>
                    </td>
                    <td className="px-3 py-2">
                      {isZero ? <Pill tone="danger">Zero / negative</Pill> :
                        isLow ? <Pill tone="warning">Low stock</Pill> : <Pill tone="success">In stock</Pill>}
                      {product.low_stock_threshold !== null && <p className="mt-1 text-xs text-zinc-500">Threshold: {product.low_stock_threshold}</p>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {products.data && (
          <Pagination page={page} totalPages={totalPages} total={products.data.total} onPageChange={setPage} />
        )}
      </section>
    </div>
  );
}
