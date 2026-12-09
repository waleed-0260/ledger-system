"use client";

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
      title="Journal entry"
      onClose={onClose}
      size="lg"
    >
      {isPending && <p className="text-sm text-zinc-500">Loading entry...</p>}
      {isError && (
        <p className="text-sm text-red-600">
          Could not load the journal entry.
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
              {data.kind === "reversal" ? "Reversal" : "Posted"}
            </Pill>
            {data.bill && (
              <Link
                href={`/bills/${data.bill.id}`}
                className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
              >
                Bill {data.bill.bill_no}
              </Link>
            )}
          </div>

          <p className="text-sm text-zinc-600 dark:text-zinc-300">
            {data.description ?? "No description"}
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
                  <th className="px-2 py-2 font-medium">Account</th>
                  <th className="px-2 py-2 font-medium">Note</th>
                  <th className="px-2 py-2 text-right font-medium">Debit</th>
                  <th className="px-2 py-2 text-right font-medium">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {data.lines.map((line) => (
                  <tr key={line.id}>
                    <td className="px-2 py-2">
                      <span className="font-mono text-xs text-zinc-500">
                        {line.account_code}
                      </span>{" "}
                      {line.account_name}
                      {line.trader_id ? (
                        <span className="ml-2 text-xs text-zinc-400">
                          trader #{line.trader_id}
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
                    Totals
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
