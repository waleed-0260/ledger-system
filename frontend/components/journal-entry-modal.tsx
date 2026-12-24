"use client";

import { ledgerName } from "@/lib/i18n/bi";
import { biText as screenText } from "@/lib/i18n/bi";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { getJournalEntry } from "@/lib/api/accounting";
import { formatDate, formatPKR } from "@/lib/format";
import { Modal } from "./modal";
import { Pill } from "./primitives";

function sumCents(values: string[]): number {
  return values.reduce((total, value) => total + Math.round(Number(value) * 100), 0);
}

function centsToMoney(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function JournalEntryModal({
  entryId,
  onClose,
}: {
  entryId: string | null;
  onClose: () => void;
}) {
  const { data, isPending, isError } = useQuery({
    queryKey: ["journal-entry", entryId],
    queryFn: () => getJournalEntry(entryId as string),
    enabled: Boolean(entryId),
  });

  const debitCents = data ? sumCents(data.lines.map((line) => line.debit)) : 0;
  const creditCents = data ? sumCents(data.lines.map((line) => line.credit)) : 0;

  return (
    <Modal
      open={Boolean(entryId)}
      title={screenText("billpage.journal")}
      onClose={onClose}
      size="lg"
    >
      {isPending && <p className="text-sm text-zinc-500">{screenText("screen.loadingEntry")}</p>}
      {isError && (
        <p className="text-sm text-red-600">
          {screenText("screen.couldNotLoadTheJournalEntry")}
        </p>
      )}
      {data && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="font-mono text-xs text-zinc-500">
              {data.entry_no}
            </span>
            <span>{formatDate(data.entry_date)}</span>
            <Pill tone={data.kind === "reversal" ? "danger" : "success"}>
              {data.kind === "reversal" ? "واپسی" : "درج شدہ"}
            </Pill>
            {data.bill && (
              <Link
                href={`/bills/${data.bill.id}`}
                className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
              >
                {screenText("billpage.title")} {data.bill.bill_no}
              </Link>
            )}
          </div>

          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            {data.description ?? "تفصیل درج نہیں"}
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                  <th className="px-2 py-2 font-medium">{screenText("billpage.account")}</th>
                  <th className="px-2 py-2 font-medium">{screenText("billpage.note")}</th>
                  <th className="px-2 py-2 text-right font-medium">{screenText("col.debit")}</th>
                  <th className="px-2 py-2 text-right font-medium">{screenText("col.credit")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {data.lines.map((line) => (
                  <tr key={line.id}>
                    <td className="px-2 py-2">
                      <span className="font-mono text-xs text-zinc-500">
                        {line.account_code}
                      </span>{" "}
                      {ledgerName(line.account_name)}
                      {line.trader_id ? (
                        <span className="ml-2 text-xs text-zinc-400">
                          بیوپاری نمبر {line.trader_id}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-2 py-2 text-zinc-500">
                      {line.line_note ?? "-"}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {formatPKR(line.debit)}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">
                      {formatPKR(line.credit)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-zinc-300 font-semibold dark:border-zinc-700">
                  <td className="px-2 py-2" colSpan={2}>
                    {screenText("screen.totals")}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">
                    {formatPKR(centsToMoney(debitCents))}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">
                    {formatPKR(centsToMoney(creditCents))}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </Modal>
  );
}
