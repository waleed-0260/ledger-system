"use client";

import { biText as screenText } from "@/lib/i18n/bi";
import { useLocalDate } from "@/lib/use-local-date";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listTraders } from "@/lib/api/traders";
import type { Trader } from "@/lib/api/types";
import {
  createStockReceiving,
  listStockProducts,
  listStockUnits,
  type StockReceivingResult,
} from "@/lib/api/stock";
import { ApiError } from "@/lib/api/client";
import { btnPrimary, btnSecondary, card, input } from "./ui";
import { FormField } from "./primitives";

type ReceivingLine = {
  productId: string;
  unitId: string;
  quantity: string;
};

function emptyLine(): ReceivingLine {
  return { productId: "", unitId: "", quantity: "" };
}

export function StockReceivingView() {
  const queryClient = useQueryClient();
  const products = useQuery({
    queryKey: ["stock-products", "receiving-selector"],
    queryFn: () => listStockProducts({ page: 1, limit: 100 }),
  });
  const units = useQuery({
    queryKey: ["stock-units"],
    queryFn: listStockUnits,
  });
  const traders = useQuery({
    queryKey: ["traders", "active", "stock-receiving"],
    queryFn: async () => {
      const response = await listTraders({ active: true, page: 1, limit: 100 });
      const rows = (response as typeof response & { rows?: Trader[] }).rows ?? response.data;
      return { ...response, rows };
    },
  });
  const [traderId, setTraderId] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [receivedDate, setReceivedDate] = useLocalDate();
  const [lines, setLines] = useState<ReceivingLine[]>([emptyLine()]);
  const [result, setResult] = useState<StockReceivingResult | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: createStockReceiving,
    onSuccess: (receiving) => {
      setLines([emptyLine()]);
      setResult(receiving);
      setSubmitError(null);
      queryClient.invalidateQueries({ queryKey: ["stock-products"] });
      queryClient.invalidateQueries({ queryKey: ["stock-product-ledger"] });
    },
    onError: (error) => {
      setSubmitError(error instanceof ApiError ? error.message : "Could not record receiving.");
    },
  });

  function updateLine(index: number, patch: Partial<ReceivingLine>) {
    setLines((current) => current.map((line, lineIndex) =>
      lineIndex === index ? { ...line, ...patch } : line
    ));
  }

  function selectProduct(index: number, productId: string) {
    const product = products.data?.rows.find((row) => row.id === productId);
    updateLine(index, { productId, unitId: product?.default_unit_id ?? "" });
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setResult(null);
    setSubmitError(null);
    if (!traderId || lines.length === 0 || lines.some((line) =>
      !line.productId || !line.unitId || !line.quantity.trim() || Number(line.quantity) <= 0
    )) {
      setSubmitError("Choose a trader and complete each product, unit, and positive quantity.");
      return;
    }
    create.mutate({
      trader_id: traderId,
      ...(vehicleNo.trim() ? { vehicle_no: vehicleNo.trim() } : {}),
      received_date: receivedDate,
      lines: lines.map((line) => ({
        product_id: line.productId,
        unit_id: line.unitId,
        quantity: line.quantity.trim(),
      })),
    });
  }

  const dependenciesLoading = products.isPending || units.isPending || traders.isPending;
  const dependenciesFailed = products.isError || units.isError || traders.isError;

  return (
    <section className={`${card} space-y-4 p-4`}>
      <div>
        <h2 className="text-sm font-semibold">{screenText("stock.in")}</h2>
        <p className="mt-1 text-xs text-zinc-500">{screenText("screen.recordReceivedQuantitiesTheirTraderAllocationAndVehicle")}</p>
      </div>

      {dependenciesFailed && (
        <p className="text-sm text-red-600">
          {screenText("screen.couldNotLoad")} {products.isError ? "products" : units.isError ? "units" : "active traders"}. Refresh the page to try again.
        </p>
      )}
      {result && (
        <p className="text-sm text-emerald-700">
          {screenText("screen.receiving")} {result.receiving_no} recorded for {result.received_date}.
        </p>
      )}
      {submitError && <p className="text-sm text-red-600">{submitError}</p>}

      <form className="space-y-4" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <FormField label={screenText("billpage.trader")}>
            <select
              className={input}
              required
              value={traderId}
              onChange={(event) => setTraderId(event.target.value)}
              disabled={dependenciesLoading || traders.isError}
            >
              <option value="">{screenText("trader.select")}</option>
              {traders.data?.rows.map((trader) => (
                <option key={trader.id} value={trader.id}>
                  {trader.trader_code} · {trader.name}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label={screenText("screen.vehicleRegistration")}>
            <input className={input} value={vehicleNo} onChange={(event) => setVehicleNo(event.target.value)} placeholder="e.g. ABC-123" />
          </FormField>
          <FormField label={screenText("screen.receivedDate")}>
            <input className={input} type="date" required value={receivedDate} onChange={(event) => setReceivedDate(event.target.value)} />
          </FormField>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{screenText("screen.receivedProducts")}</h2>
            <button type="button" className={btnSecondary} onClick={() => setLines((current) => [...current, emptyLine()])}>
              {screenText("screen.addLine")}
            </button>
          </div>
          <div className="space-y-2">
            {lines.map((line, index) => (
              <div key={index} className="grid gap-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800 sm:grid-cols-[minmax(12rem,2fr)_minmax(9rem,1fr)_minmax(8rem,1fr)_auto]">
                <FormField label={`Product ${index + 1}`}>
                  <select
                    className={input}
                    required
                    value={line.productId}
                    onChange={(event) => selectProduct(index, event.target.value)}
                    disabled={dependenciesLoading || products.isError}
                  >
                    <option value="">{screenText("screen.selectProduct")}</option>
                    {products.data?.rows.map((product) => (
                      <option key={product.id} value={product.id}>{product.code} · {product.name_en}</option>
                    ))}
                  </select>
                </FormField>
                <FormField label={screenText("product.unit")}>
                  <select
                    className={input}
                    required
                    value={line.unitId}
                    onChange={(event) => updateLine(index, { unitId: event.target.value })}
                    disabled={dependenciesLoading || units.isError}
                  >
                    <option value="">{screenText("billpage.selectUnit")}</option>
                    {units.data?.map((unit) => (
                      <option key={unit.id} value={unit.id}>{unit.code} · {unit.name}</option>
                    ))}
                  </select>
                </FormField>
                <FormField label={screenText("product.quantity")}>
                  <input
                    className={input}
                    type="number"
                    min="0"
                    step="0.001"
                    required
                    value={line.quantity}
                    onChange={(event) => updateLine(index, { quantity: event.target.value })}
                  />
                </FormField>
                <div className="flex items-end">
                  <button
                    type="button"
                    className={btnSecondary}
                    disabled={lines.length === 1}
                    onClick={() => setLines((current) => current.filter((_, lineIndex) => lineIndex !== index))}
                  >
                    {screenText("billpage.removeItemConfirm")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <button className={btnPrimary} type="submit" disabled={create.isPending || dependenciesLoading || dependenciesFailed || !products.data?.rows.length || !traders.data?.rows.length || !units.data?.length}>
          {create.isPending ? "Recording..." : "Record receiving"}
        </button>
      </form>
    </section>
  );
}
