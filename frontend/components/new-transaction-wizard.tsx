"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createBill, type CreateBillInput } from "@/lib/api/bills";
import type { Purchaser } from "@/lib/api/purchasers";
import { listStockProducts } from "@/lib/api/stock";
import type { BillDirection, TraderSummary } from "@/lib/api/types";
import { ApiError } from "@/lib/api/client";
import { TraderCombobox } from "./trader-combobox";
import { PurchaserCombobox } from "./purchaser-combobox";
import { ResumeDrafts } from "./resume-drafts";
import { btnPrimary, btnSecondary, card, input, label } from "./ui";

function todayISO(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

const STEPS = ["Trader", "Bill", "Details"] as const;

type IncomingDraft = {
  key: number;
  productId: string;
  quantity: string;
};

function Stepper({ step }: { step: number }) {
  return (
    <ol className="flex items-center gap-2">
      {STEPS.map((name, index) => {
        const number = index + 1;
        const state =
          number < step ? "done" : number === step ? "current" : "todo";
        return (
          <li key={name} className="flex items-center gap-2">
            <span
              className={
                "flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold " +
                (state === "current"
                  ? "bg-emerald-600 text-white"
                  : state === "done"
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                    : "bg-zinc-200 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400")
              }
            >
              {state === "done" ? "✓" : number}
            </span>
            <span
              className={
                "text-sm " +
                (state === "current"
                  ? "font-semibold text-zinc-900 dark:text-zinc-100"
                  : "text-zinc-500")
              }
            >
              {name}
            </span>
            {index < STEPS.length - 1 && (
              <span className="mx-1 h-px w-6 bg-zinc-300 dark:bg-zinc-700" />
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function NewTransactionWizard() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [step, setStep] = useState(1);
  const [trader, setTrader] = useState<TraderSummary | null>(null);
  const [purchaser, setPurchaser] = useState<Purchaser | null>(null);
  const [direction, setDirection] = useState<BillDirection>("payable_to_trader");
  const [billDate, setBillDate] = useState(todayISO);
  const [notes, setNotes] = useState("");
  const [vehicleBill, setVehicleBill] = useState(false);
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [vehicleMarka, setVehicleMarka] = useState("");
  const [arrivalDate, setArrivalDate] = useState(todayISO);
  const [incomingItems, setIncomingItems] = useState<IncomingDraft[]>([
    { key: 0, productId: "", quantity: "" },
  ]);
  const [nextIncomingKey, setNextIncomingKey] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const stockProducts = useQuery({
    queryKey: ["stock-products", "vehicle-bill-incoming"],
    queryFn: () => listStockProducts({ page: 1, limit: 100 }),
    enabled: step === 2 && vehicleBill,
  });
  const nagProducts = (stockProducts.data?.rows ?? []).filter(
    (product) => product.unit_code.toLowerCase() === "nag"
  );

  const create = useMutation({
    mutationFn: createBill,
    onSuccess: (bill) => {
      queryClient.invalidateQueries({ queryKey: ["bills"] });
      router.push(`/bills/${bill.id}`);
    },
  });

  function selectTrader(next: TraderSummary) {
    setTrader(next);
    setVehicleMarka(next.marka ?? "");
    setStep(2);
  }

  async function submit() {
    if (!trader) return;
    setError(null);

    let vehicle: CreateBillInput["vehicle"];
    if (vehicleBill) {
      if (!vehicleNumber.trim()) {
        setError("Vehicle number is required");
        return;
      }
      if (stockProducts.isError) {
        setError("Could not load stock products for incoming goods");
        return;
      }

      const enteredItems = incomingItems.filter(
        (item) => item.productId || item.quantity.trim()
      );
      if (
        enteredItems.length === 0 ||
        enteredItems.some(
          (item) =>
            !item.productId ||
            !item.quantity.trim() ||
            !Number.isFinite(Number(item.quantity)) ||
            Number(item.quantity) <= 0 ||
            !nagProducts.some((product) => product.id === item.productId)
        )
      ) {
        setError("Add at least one valid product with a positive incoming nags quantity");
        return;
      }

      vehicle = {
        vehicle_number: vehicleNumber.trim(),
        ...(vehicleMarka.trim() ? { marka: vehicleMarka.trim() } : {}),
        arrival_date: arrivalDate,
        incoming_items: enteredItems.map((item) => {
          const product = nagProducts.find(
            (candidate) => candidate.id === item.productId
          );
          return {
            product_id: item.productId,
            item_name: product?.name_en ?? "",
            unit: product?.unit_code ?? "nag",
            quantity: item.quantity.trim(),
          };
        }),
      };
    }

    try {
      await create.mutateAsync({
        trader_id: trader.id,
        ...(!vehicleBill && purchaser ? { purchaser_id: purchaser.id } : {}),
        direction: vehicleBill ? "payable_to_trader" : direction,
        bill_date: billDate,
        notes: notes.trim() || null,
        ...(vehicle ? { vehicle } : {}),
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create bill");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            New business transaction
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            A bill is created as a draft the moment you choose a trader.
          </p>
        </div>
        <Stepper step={step} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {step === 1 && (
            <section className={`${card} p-5`}>
              <h2 className="text-sm font-semibold">1. Select or register trader</h2>
              <p className="mb-3 mt-1 text-sm text-zinc-500">
                Search the register. Only matching traders load (max 20).
              </p>
              <TraderCombobox
                value={trader}
                onSelect={selectTrader}
                onClear={() => {
                  setTrader(null);
                  setStep(1);
                }}
              />
            </section>
          )}

          {step === 2 && trader && (
            <section className={`${card} p-5`}>
              <h2 className="text-sm font-semibold">2. Create bill</h2>
              <div className="mb-4 mt-3 flex items-center justify-between rounded-md border border-zinc-200 px-3 py-2 dark:border-zinc-700">
                <div>
                  <div className="text-sm font-medium">{trader.name}</div>
                  {trader.marka && (
                    <div className="text-xs text-zinc-600 dark:text-zinc-300">
                      {trader.marka}
                    </div>
                  )}
                  <div className="text-xs text-zinc-500">
                    {trader.trader_code}
                    {trader.phone ? ` · ${trader.phone}` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  className={btnSecondary}
                  onClick={() => setStep(1)}
                >
                  Change trader
                </button>
              </div>

              <label className="mb-4 flex items-start gap-2 rounded-md border border-zinc-200 p-3 text-sm dark:border-zinc-700">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={vehicleBill}
                  onChange={(event) => {
                    setVehicleBill(event.target.checked);
                    if (event.target.checked) {
                      setDirection("payable_to_trader");
                      setPurchaser(null);
                    }
                    setError(null);
                  }}
                />
                <span>
                  <span className="block font-medium">Vehicle-wise bill</span>
                  <span className="text-xs text-zinc-500">
                    Create a separate bill for this visit. A vehicle can bring goods multiple times in one day.
                  </span>
                </span>
              </label>

              {!vehicleBill && (
                <div className="mb-4">
                  <PurchaserCombobox
                    value={purchaser}
                    onChange={setPurchaser}
                  />
                </div>
              )}

              {error && (
                <div className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <div className={label}>Direction</div>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        "payable_to_trader",
                        "receivable_from_trader",
                      ] as BillDirection[]
                    ).map((option) => (
                      <button
                        key={option}
                        type="button"
                        className={
                          "rounded-md border px-3 py-1.5 text-sm font-medium transition " +
                          (direction === option
                            ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"
                            : "border-zinc-300 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800")
                        }
                        onClick={() => setDirection(option)}
                        disabled={
                          vehicleBill && option === "receivable_from_trader"
                        }
                      >
                        {option === "payable_to_trader"
                          ? "We owe trader (payable)"
                          : "Trader owes us (receivable)"}
                      </button>
                    ))}
                  </div>
                </div>
                {vehicleBill && (
                  <>
                    <div>
                      <label className={`${label} text-sm`} htmlFor="vehicle-number">
                        Vehicle Number / گاڑی نمبر <span className="text-red-600">*</span>
                      </label>
                      <input
                        id="vehicle-number"
                        className={`${input} border-emerald-500 font-medium`}
                        value={vehicleNumber}
                        onChange={(event) => setVehicleNumber(event.target.value)}
                        placeholder="e.g. ABC-123"
                        autoComplete="off"
                        required
                      />
                    </div>
                    <div>
                      <label className={label} htmlFor="vehicle-marka">
                        Marka
                      </label>
                      <input
                        id="vehicle-marka"
                        className={input}
                        value={vehicleMarka}
                        onChange={(event) => setVehicleMarka(event.target.value)}
                      />
                    </div>
                    <div>
                      <label className={label} htmlFor="vehicle-arrival-date">
                        Arrival date
                      </label>
                      <input
                        id="vehicle-arrival-date"
                        type="date"
                        className={input}
                        value={arrivalDate}
                        onChange={(event) => setArrivalDate(event.target.value)}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <div className="mb-2 flex items-center justify-between">
                        <div>
                          <div className={label}>Incoming goods</div>
                          <p className="text-xs text-zinc-500">
                            Select stock products measured in nags.
                          </p>
                        </div>
                        <button
                          type="button"
                          className={btnSecondary}
                          onClick={() => {
                            setIncomingItems((items) => [
                              ...items,
                              {
                                key: nextIncomingKey,
                                productId: "",
                                quantity: "",
                              },
                            ]);
                            setNextIncomingKey((key) => key + 1);
                          }}
                        >
                          Add incoming row
                        </button>
                      </div>
                      {stockProducts.isPending && (
                        <p className="py-2 text-sm text-zinc-500">
                          Loading stock products...
                        </p>
                      )}
                      {stockProducts.isError && (
                        <p className="py-2 text-sm text-red-600">
                          Could not load stock products. Check the stock-products API and retry.
                        </p>
                      )}
                      {!stockProducts.isPending &&
                        !stockProducts.isError &&
                        nagProducts.length === 0 && (
                          <p className="py-2 text-sm text-amber-700">
                            No active stock products use the nags unit.
                          </p>
                        )}
                      <div className="space-y-2">
                        {incomingItems.map((item, index) => {
                          const product = nagProducts.find(
                            (candidate) => candidate.id === item.productId
                          );
                          return (
                            <div
                              key={item.key}
                              className="grid gap-2 rounded-md border border-zinc-200 p-3 sm:grid-cols-[minmax(0,2fr)_minmax(7rem,1fr)_minmax(7rem,1fr)_auto] sm:items-end dark:border-zinc-700"
                            >
                              <div>
                                <label
                                  className={label}
                                  htmlFor={`incoming-product-${item.key}`}
                                >
                                  Product {index + 1}
                                </label>
                                <select
                                  id={`incoming-product-${item.key}`}
                                  className={input}
                                  value={item.productId}
                                  disabled={stockProducts.isPending || stockProducts.isError}
                                  onChange={(event) =>
                                    setIncomingItems((items) =>
                                      items.map((row) =>
                                        row.key === item.key
                                          ? { ...row, productId: event.target.value }
                                          : row
                                      )
                                    )
                                  }
                                >
                                  <option value="">Select product...</option>
                                  {nagProducts.map((candidate) => (
                                    <option key={candidate.id} value={candidate.id}>
                                      {candidate.code} · {candidate.name_en}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <div className={label}>Unit</div>
                                <div className="rounded-md border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-700">
                                  {product?.unit_code ?? "—"}
                                </div>
                              </div>
                              <div>
                                <label
                                  className={label}
                                  htmlFor={`incoming-quantity-${item.key}`}
                                >
                                  Nags
                                </label>
                                <input
                                  id={`incoming-quantity-${item.key}`}
                                  className={`${input} text-right tabular-nums`}
                                  type="number"
                                  min="0.001"
                                  step="0.001"
                                  value={item.quantity}
                                  onChange={(event) =>
                                    setIncomingItems((items) =>
                                      items.map((row) =>
                                        row.key === item.key
                                          ? { ...row, quantity: event.target.value }
                                          : row
                                      )
                                    )
                                  }
                                />
                              </div>
                              <button
                                type="button"
                                className={btnSecondary}
                                onClick={() =>
                                  setIncomingItems((items) =>
                                    items.filter((row) => row.key !== item.key)
                                  )
                                }
                              >
                                Remove
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
                <div>
                  <label className={label} htmlFor="bill-date">
                    Bill date
                  </label>
                  <input
                    id="bill-date"
                    type="date"
                    className={input}
                    value={billDate}
                    onChange={(e) => setBillDate(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={label} htmlFor="bill-notes">
                    Notes (optional)
                  </label>
                  <textarea
                    id="bill-notes"
                    className={input}
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>
              </div>

              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  className={btnSecondary}
                  onClick={() => setStep(1)}
                >
                  Back
                </button>
                <button
                  type="button"
                  className={btnPrimary}
                  onClick={submit}
                  disabled={
                    create.isPending ||
                    (vehicleBill && stockProducts.isPending)
                  }
                >
                  {create.isPending ? "Creating..." : "Create bill"}
                </button>
              </div>
            </section>
          )}

          {step === 1 && (
            <div className="mt-4">
              <ResumeDrafts limit={5} />
            </div>
          )}
        </div>

        <aside className={`${card} p-5`}>
          <h2 className="text-sm font-semibold">How it works</h2>
          <ol className="mt-2 space-y-2 text-sm text-zinc-500">
            <li>1. Choose a trader from the register.</li>
            <li>2. Set the bill date, optionally record incoming vehicle goods, and create the draft.</li>
            <li>3. Enter sales lines; totals are recalculated by the server.</li>
          </ol>
        </aside>
      </div>
    </div>
  );
}
