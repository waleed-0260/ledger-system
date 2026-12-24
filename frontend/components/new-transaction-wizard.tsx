"use client";

import { biText as screenText } from "@/lib/i18n/bi";
import { useLocalDate } from "@/lib/use-local-date";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createBill, type CreateBillInput } from "@/lib/api/bills";
import type { Purchaser } from "@/lib/api/purchasers";
import type { BillDirection, TraderSummary } from "@/lib/api/types";
import { ApiError } from "@/lib/api/client";
import { TraderCombobox } from "./trader-combobox";
import { PurchaserCombobox } from "./purchaser-combobox";
import { ResumeDrafts } from "./resume-drafts";
import { btnPrimary, btnSecondary, card, input, label } from "./ui";

const STEPS = [screenText("billpage.trader"), screenText("billpage.title"), screenText("wizard.details")] as const;
function Stepper({ step }: { step: number }) {
  return (
    <ol className="flex flex-wrap items-center gap-2">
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
              {state === "done" ? "" : number}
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
  const [billDate, setBillDate] = useLocalDate();
  const [notes, setNotes] = useState("");
  const [vehicleBill, setVehicleBill] = useState(false);
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [vehicleMarka, setVehicleMarka] = useState("");
  const [arrivalDate, setArrivalDate] = useLocalDate();
  const [error, setError] = useState<string | null>(null);



  const create = useMutation({
    mutationFn: createBill,
    onSuccess: (bill) => {
      queryClient.invalidateQueries({ queryKey: ["bills"] });
      queryClient.invalidateQueries({ queryKey: ["stock-products"] });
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
      vehicle = {
        vehicle_number: vehicleNumber.trim(),
        ...(vehicleMarka.trim() ? { marka: vehicleMarka.trim() } : {}),
        arrival_date: arrivalDate,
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
            {screenText("screen.newBusinessTransaction")}
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            {screenText("screen.createADraftToEnterSalesDeductionsAndExpenses")}
          </p>
        </div>
        <Stepper step={step} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {step === 1 && (
            <section className={`${card} p-5`}>
              <h2 className="text-sm font-semibold">1. {screenText("wizard.choose")}</h2>
              <p className="mb-3 mt-1 text-sm text-zinc-500">
                {screenText("screen.searchTheRegisterOnlyMatchingTradersLoadMax20")}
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
              <h2 className="text-sm font-semibold">2. {screenText("bill.create")}</h2>
              <div className="mb-4 mt-3 flex flex-wrap items-center justify-between rounded-md border border-zinc-200 px-3 py-2 dark:border-zinc-700">
                <div>
                  <div className="text-sm font-medium">{trader.name}</div>
                  {trader.marka && (
                    <div className="text-xs text-zinc-600 dark:text-zinc-300">
                      {trader.marka}
                    </div>
                  )}
                  <div className="text-xs text-zinc-500">
                    {trader.trader_code}
                    {trader.phone ? `${trader.phone}` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  className={btnSecondary}
                  onClick={() => setStep(1)}
                >
                  {screenText("screen.changeTrader")}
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
                  <span className="block font-medium">{screenText("vehicle.billWise")}</span>
                  <span className="text-xs text-zinc-500">
                    {screenText("screen.createASeparateBillForThisVisitAVehicleCanBringGoodsMul")}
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
                  <div className={label}>{screenText("billpage.direction")}</div>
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
                          "app-button rounded-xl border px-3 py-2 text-sm font-medium transition " +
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
                          ? screenText("wizard.pay")
                          : screenText("wizard.receive")}
                      </button>
                    ))}
                  </div>
                </div>
                {vehicleBill && (
                  <>
                    <div>
                      <label className={`${label} text-sm`} htmlFor="vehicle-number">
                        {screenText("vehicle.number")} <span className="text-red-600">*</span>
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
                        {screenText("trader.marka")}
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
                        {screenText("billpage.arrivalDate")}
                      </label>
                      <input
                        id="vehicle-arrival-date"
                        type="date"
                        className={input}
                        value={arrivalDate}
                        onChange={(event) => setArrivalDate(event.target.value)}
                      />
                    </div>
                  </>
                )}
                <div>
                  <label className={label} htmlFor="bill-date">
                    {screenText("bill.date")}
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
                    {screenText("screen.notesOptional")}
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
                  {screenText("screen.back")}
                </button>
                <button
                  type="button"
                  className={btnPrimary}
                  onClick={submit}
                  disabled={create.isPending}
                >
                  {create.isPending ? screenText("wizard.creating") : screenText("bill.create")}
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
          <h2 className="text-sm font-semibold">{screenText("screen.howItWorks")}</h2>
          <ol className="mt-2 space-y-2 text-sm text-zinc-500">
            <li>{screenText("screen.1ChooseATraderFromTheRegister")}</li>
            <li>{screenText("screen.2SetTheBillDateOptionallyRecordIncomingVehicleGoodsAndC")}</li>
            <li>{screenText("screen.3EnterSalesAndApplicableDeductionsThenReviewTheTotalsBe")}</li>
          </ol>
        </aside>
      </div>
    </div>
  );
}
