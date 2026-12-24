"use client";

import { biText as screenText } from "@/lib/i18n/bi";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { listBills } from "@/lib/api/bills";
import type { BillStatus } from "@/lib/api/types";
import { formatDate, formatPKR } from "@/lib/format";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { Pagination } from "./pagination";
import { PageHeader, Pill, TableMessage } from "./primitives";
import { btnPrimary, card, input } from "./ui";

const PAGE_SIZE = 25;

const STATUS_TONE: Record<BillStatus, "success" | "muted" | "warning" | "danger"> = {
  draft: "warning",
  confirmed: "success",
  cancelled: "muted",
  void: "danger",
};

export function BillsRegisterView({
  initialVehicleNumber = "",
}: {
  initialVehicleNumber?: string;
}) {
  const [vehicleNumber, setVehicleNumber] = useState(initialVehicleNumber);
  const [page, setPage] = useState(1);
  const term = useDebouncedValue(vehicleNumber, 300).trim();

  const { data, isPending, isError } = useQuery({
    queryKey: ["bills", "register", { vehicle_number: term, page }],
    queryFn: () =>
      listBills({
        vehicle_number: term || undefined,
        page,
        limit: PAGE_SIZE,
      }),
  });

  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <PageHeader
        title="Bills"
        description={screenText("screen.searchByVehicleNumberToViewEverySeparateBillAndOpenItsI")}
        actions={
          <Link href="/transactions/new" className={btnPrimary}>
            {screenText("bill.create")}
          </Link>
        }
      />

      <section className={`${card} p-4`}>
        <label
          className="mb-1 block text-sm font-semibold"
          htmlFor="bill-vehicle-search"
        >
          Vehicle Number / گاڑی نمبر
        </label>
        <input
          id="bill-vehicle-search"
          className={input}
          value={vehicleNumber}
          onChange={(event) => {
            setVehicleNumber(event.target.value);
            setPage(1);
          }}
          placeholder={screenText("screen.enterAVehicleNumber")}
          autoComplete="off"
        />
        <p className="mt-1 text-xs text-zinc-500">
          {screenText("screen.repeatedVisitsAppearAsSeparateBillsWithTheirOwnBillNumb")}
        </p>
      </section>

      <section className={card}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                <th className="px-3 py-2">{screenText("billpage.billNo")}</th>
                <th className="px-3 py-2">{screenText("date.title")}</th>
                <th className="px-3 py-2">{screenText("vehicle.number")}</th>
                <th className="px-3 py-2">{screenText("billpage.trader")}</th>
                <th className="px-3 py-2">{screenText("billpage.status")}</th>
                <th className="px-3 py-2 text-right">{screenText("sales.net")}</th>
                <th className="px-3 py-2 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {isPending && (
                <TableMessage colSpan={7}>
                  {screenText("screen.loadingBills")}
                </TableMessage>
              )}
              {isError && (
                <TableMessage colSpan={7} tone="danger">
                  {screenText("screen.couldNotLoadBills")}
                </TableMessage>
              )}
              {data?.data.map((bill) => (
                <tr key={bill.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">
                    <Link
                      href={`/bills/${bill.id}`}
                      className="text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      {bill.bill_no}
                    </Link>
                    <div className="text-zinc-500">ID {bill.id}</div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    {formatDate(bill.bill_date)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 font-medium">
                    {bill.vehicle?.vehicle_number ? (
                      <Link
                        href={`/bills?vehicle_number=${encodeURIComponent(bill.vehicle.vehicle_number)}`}
                        className="text-emerald-700 hover:underline dark:text-emerald-400"
                      >
                        {bill.vehicle.vehicle_number}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <div>{bill.trader.name}</div>
                    <div className="text-xs text-zinc-500">{bill.trader.trader_code}</div>
                  </td>
                  <td className="px-3 py-2">
                    <Pill tone={STATUS_TONE[bill.status]}>{bill.status}</Pill>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                    {formatPKR(bill.net_amount)}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Link
                      href={`/bills/${bill.id}`}
                      className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      {screenText("screen.viewBill")}
                    </Link>
                  </td>
                </tr>
              ))}
              {data?.data.length === 0 && (
                <TableMessage colSpan={7}>
                  {term
                    ? "No bills found for this vehicle number."
                    : "No bills found."}
                </TableMessage>
              )}
            </tbody>
          </table>
        </div>
        {data && (
          <div className="px-4 pb-4">
            <Pagination
              page={page}
              totalPages={totalPages}
              total={data.total}
              onPageChange={setPage}
            />
          </div>
        )}
      </section>
    </div>
  );
}
