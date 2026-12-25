"use client";

import { displayDecimal } from "@/lib/format";
import { biText as screenText } from "@/lib/i18n/bi";
import Link from "next/link";
import { useLocalDate } from "@/lib/use-local-date";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listTraders } from "@/lib/api/traders";
import type { Trader } from "@/lib/api/types";
import { ApiError } from "@/lib/api/client";
import {
  createStockProduct,
  createStockReceiving,
  getStockSettings,
  listStockProducts,
  listStockUnits,
  updateStockSettings,
  type StockReceivingResult,
} from "@/lib/api/stock";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { btnPrimary, card, input } from "./ui";
import { FormField, PageHeader, Pill, TableMessage } from "./primitives";
import { Pagination } from "./pagination";

const PAGE_SIZE = 20;
const NEW_PRODUCT = "__new__";

function StockSetupForm() {
  const queryClient = useQueryClient();
  const products = useQuery({
    queryKey: ["stock-products", "setup-selector"],
    queryFn: () => listStockProducts({ page: 1, limit: 100 }),
  });
  const units = useQuery({ queryKey: ["stock-units"], queryFn: listStockUnits });
  const traders = useQuery({
    queryKey: ["traders", "active", "stock-setup"],
    queryFn: async () => {
      const response = await listTraders({ active: true, page: 1, limit: 100 });
      const rows = (response as typeof response & { rows?: Trader[] }).rows ?? response.data;
      return { ...response, rows };
    },
  });

  const [productId, setProductId] = useState(NEW_PRODUCT);
  const [code, setCode] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [nameUr, setNameUr] = useState("");
  const [category, setCategory] = useState("");
  const [unitId, setUnitId] = useState("");
  const [threshold, setThreshold] = useState("");
  const [traderId, setTraderId] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [receivedDate, setReceivedDate] = useLocalDate();
  const [quantity, setQuantity] = useState("");
  const [result, setResult] = useState<StockReceivingResult | null>(null);
  const [createdName, setCreatedName] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  const isNew = productId === NEW_PRODUCT;
  const selectedProduct = products.data?.rows.find((row) => row.id === productId);
  const effectiveUnitId = isNew ? unitId : (selectedProduct?.default_unit_id ?? "");

  function reset() {
    setProductId(NEW_PRODUCT);
    setCode("");
    setNameEn("");
    setNameUr("");
    setCategory("");
    setUnitId("");
    setThreshold("");
    setQuantity("");
    setVehicleNo("");
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    setResult(null);
    setCreatedName(null);
    if (!traderId) { setSubmitError("اس مال کا بیوپاری منتخب کریں۔"); return; }
    if (!quantity.trim() || Number(quantity) <= 0) { setSubmitError("صفر سے زیادہ مقدار درج کریں۔"); return; }
    if (isNew && (!nameEn.trim() || !unitId)) { setSubmitError("شے کا نام اور اکائی درج کریں۔"); return; }
    if (!isNew && !productId) { setSubmitError("شے منتخب کریں۔"); return; }

    setIsPending(true);
    try {
      let targetProductId = productId;
      let targetUnitId = effectiveUnitId;
      let productLabel = selectedProduct?.name_en ?? nameEn.trim();

      if (isNew) {
        const created = await createStockProduct({
          ...(code.trim() ? { code: code.trim() } : {}),
          name_en: nameEn.trim(),
          ...(nameUr.trim() ? { name_ur: nameUr.trim() } : {}),
          ...(category.trim() ? { category: category.trim() } : {}),
          default_unit_id: unitId,
          ...(threshold.trim() ? { low_stock_threshold: threshold.trim() } : {}),
        });
        targetProductId = created.id;
        targetUnitId = created.default_unit_id;
        productLabel = created.name_en;
      }

      const receiving = await createStockReceiving({
        trader_id: traderId,
        ...(vehicleNo.trim() ? { vehicle_no: vehicleNo.trim() } : {}),
        received_date: receivedDate,
        lines: [{ product_id: targetProductId, unit_id: targetUnitId, quantity: quantity.trim() }],
      });

      setResult(receiving);
      setCreatedName(productLabel);
      reset();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["stock-products"] }),
        queryClient.invalidateQueries({ queryKey: ["stock-product-ledger"] }),
      ]);
    } catch (error) {
      setSubmitError(error instanceof ApiError ? error.message : "اسٹاک محفوظ نہیں ہو سکا۔");
    } finally {
      setIsPending(false);
    }
  }

  const depsLoading = products.isPending || units.isPending || traders.isPending;
  const depsFailed = products.isError || units.isError || traders.isError;

  return (
    <section className={`${card} space-y-4 p-4`}>
      <div>
        <h2 className="text-sm font-semibold">{screenText("screen.addProductStockIn")}</h2>
        <p className="mt-1 text-xs text-zinc-500">{screenText("screen.createAProductIfNeededAndRecordReceivedStockWithTraderA")}</p>
      </div>

      {depsFailed && (
        <p className="text-sm text-red-600">
          {screenText("screen.couldNotLoad")} {products.isError ? "products" : units.isError ? "units" : "active traders"}۔ دوبارہ کوشش کریں۔
        </p>
      )}
      {result && (
        <p className="text-sm text-emerald-700">
          {createdName ? `${createdName} محفوظ ہو گیا۔ ` : ""}{screenText("screen.receiving")} {result.receiving_no} کی تاریخ {result.received_date}.
        </p>
      )}
      {submitError && <p className="text-sm text-red-600">{submitError}</p>}

      <form className="space-y-4" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <FormField label={screenText("product.title")}>
            <select className={input} value={productId} onChange={(e) => { setProductId(e.target.value); }} disabled={products.isPending}>
              <option value={NEW_PRODUCT}>+ نئی شے</option>
              {products.data?.rows.map((product) => (
                <option key={product.id} value={product.id}>{product.code} - {product.name_en}</option>
              ))}
            </select>
          </FormField>

          {isNew ? (
            <>
              <FormField label={screenText("screen.productCode")}>
                <input className={input} value={code} onChange={(e) => setCode(e.target.value)} />
              </FormField>
              <FormField label={screenText("screen.englishName")}>
                <input className={input} required={isNew} value={nameEn} onChange={(e) => setNameEn(e.target.value)} />
              </FormField>
              <FormField label={screenText("screen.urduName")}>
                <input className={input} value={nameUr} onChange={(e) => setNameUr(e.target.value)} />
              </FormField>
              <FormField label={screenText("product.category")}>
                <input className={input} value={category} onChange={(e) => setCategory(e.target.value)} />
              </FormField>
              <FormField label={screenText("product.unit")}>
                <select className={input} required={isNew} value={unitId} onChange={(e) => setUnitId(e.target.value)} disabled={units.isPending || !units.data?.length}>
                  <option value="">{screenText("billpage.selectUnit")}</option>
                  {units.data?.map((unit) => (
                    <option key={unit.id} value={unit.id}>{unit.code} - {unit.name}</option>
                  ))}
                </select>
              </FormField>
              <FormField label={screenText("screen.lowStockThreshold")}>
                <input className={input} inputMode="decimal" min="0" type="number" step="0.001" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
              </FormField>
            </>
          ) : (
            <FormField label={screenText("product.unit")}>
              <input className={input} value={selectedProduct ? `${selectedProduct.unit_code} - ${selectedProduct.unit_name}` : ""} disabled readOnly />
            </FormField>
          )}

          <FormField label={screenText("billpage.trader")}>
            <select className={input} required value={traderId} onChange={(e) => setTraderId(e.target.value)} disabled={depsLoading || traders.isError}>
              <option value="">{screenText("screen.stockTrader")}</option>
              {traders.data?.rows.map((trader) => (
                <option key={trader.id} value={trader.id}>{trader.trader_code} - {trader.name}</option>
              ))}
            </select>
          </FormField>
          <FormField label={screenText("screen.quantityReceived")}>
            <input className={input} type="number" min="0" step="0.001" required value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </FormField>
          <FormField label={screenText("screen.vehicleRegistration")}>
            <input className={input} value={vehicleNo} onChange={(e) => setVehicleNo(e.target.value)} placeholder="e.g. ABC-123" />
          </FormField>
          <FormField label={screenText("screen.receivedDate")}>
            <input className={input} type="date" required value={receivedDate} onChange={(e) => setReceivedDate(e.target.value)} />
          </FormField>
        </div>

        <p className="text-xs text-zinc-500">{screenText("screen.stockIsRecordedAgainstTheSelectedTraderSoItIsNotLeftUna")}</p>

        <button className={btnPrimary} type="submit" disabled={isPending || depsLoading || depsFailed || !traders.data?.rows.length || !units.data?.length}>
          {isPending ? screenText("screen.savingStock") : isNew ? screenText("screen.createStock") : screenText("screen.recordStock")}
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
        title={screenText("screen.stockLedger")}
        description={screenText("screen.productSetupStockInBalancesStockSettingsAndPerTraderAll")}
      />

      <section className={`${card} flex flex-wrap items-center justify-between gap-3 p-4`}>
        <div>
          <h2 className="text-sm font-semibold">{screenText("screen.negativeStock")}</h2>
          <p className="mt-1 text-xs text-zinc-500">{screenText("screen.allowStockToGoBelowZeroWhenPostingStockOutTransactions")}</p>
        </div>
        {settings.isPending ? (
          <span className="text-sm text-zinc-500">{screenText("screen.loadingSetting")}</span>
        ) : settings.isError ? (
          <span className="text-sm text-red-600">{screenText("screen.couldNotLoadStockSettings")}</span>
        ) : (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={settings.data.allow_negative_stock}
              disabled={settingsUpdate.isPending}
              onChange={(event) => settingsUpdate.mutate({ allow_negative_stock: event.target.checked })}
            />
            {settingsUpdate.isPending ? screenText("screen.savingStock") : settings.data.allow_negative_stock ? screenText("screen.allowed") : screenText("screen.blocked")}
          </label>
        )}
        {settingsUpdate.isError && <p className="w-full text-sm text-red-600">{settingsUpdate.error.message || "ترتیب محفوظ نہیں ہو سکی۔"}</p>}
      </section>

      <StockSetupForm />

      <section className={`${card} p-4`}>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">{screenText("screen.products")}</h2>
            <p className="mt-1 text-xs text-zinc-500">{screenText("screen.clickAProductToViewItsLedger")}</p>
          </div>
          <FormField label={screenText("screen.searchProducts")}>
            <input
              className={input}
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder={screenText("screen.codeOrName")}
            />
          </FormField>
        </div>
        {products.isError && <p className="mb-3 text-sm text-red-600">{screenText("screen.couldNotLoadStockProducts")} {products.error.message}</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-zinc-500">
                <th className="px-3 py-2">{screenText("product.title")}</th>
                <th className="px-3 py-2">{screenText("product.category")}</th>
                <th className="px-3 py-2 text-right">{screenText("screen.currentStock")}</th>
                <th className="px-3 py-2">{screenText("screen.traderBreakdown")}</th>
                <th className="px-3 py-2">{screenText("billpage.status")}</th>
              </tr>
            </thead>
            <tbody>
              {products.isPending ? (
                <TableMessage colSpan={5}>{screenText("screen.loadingProducts")}</TableMessage>
              ) : products.isError ? (
                <TableMessage colSpan={5} tone="danger">{screenText("screen.stockProductsAreUnavailable")}</TableMessage>
              ) : products.data.rows.length === 0 ? (
                <TableMessage colSpan={5}>{screenText("screen.noStockProductsFound")}</TableMessage>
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
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{displayDecimal(product.current_stock)} {product.unit_code}</td>
                    <td className="px-3 py-2">
                      <ul className="space-y-0.5 text-xs">
                        {product.trader_breakdown.map((allocation, index) => (
                          <li key={`${allocation.trader_id ?? "unallocated"}-${index}`}>
                            {allocation.trader_name}: <span className="tabular-nums">{displayDecimal(allocation.quantity)}</span>
                          </li>
                        ))}
                        {Number(product.unallocated_stock) !== 0 && (
                          <li className="text-zinc-500">{screenText("screen.unallocated")} <span className="tabular-nums">{displayDecimal(product.unallocated_stock)}</span></li>
                        )}
                        {product.trader_breakdown.length === 0 && Number(product.unallocated_stock) === 0 && (
                          <li className="text-zinc-500">{screenText("screen.noTraderAllocation")}</li>
                        )}
                      </ul>
                    </td>
                    <td className="px-3 py-2">
                      {isZero ? <Pill tone="danger">{screenText("screen.zeroNegative")}</Pill> :
                        isLow ? <Pill tone="warning">{screenText("screen.lowStock")}</Pill> : <Pill tone="success">{screenText("screen.inStock")}</Pill>}
                      {product.low_stock_threshold !== null && <p className="mt-1 text-xs text-zinc-500">{screenText("screen.thresholdLabel")} {displayDecimal(product.low_stock_threshold)}</p>}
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
