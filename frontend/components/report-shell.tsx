"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import {
  getReportSettings,
  updateReportSettings,
} from "../lib/api/reports";
import type { ReportSettings } from "../lib/api/types";
import {
  businessToday,
  getPreviousSixDayCycle,
  getSixDayCycle,
  type ReportRange,
} from "../lib/report-dates";
import { Bi } from "../lib/i18n/bi";
import { reportLabels } from "../lib/i18n/reports";

export type ReportPreset =
  | "today"
  | "yesterday"
  | "this-cycle"
  | "last-cycle"
  | "custom";

type ReportShellProps = {
  title: ReactNode;
  description?: ReactNode;
  from: string;
  to: string;
  onRangeChange: (range: ReportRange) => void;
  initialPreset?: ReportPreset;
  loading?: boolean;
  error?: string | null;
  empty?: boolean;
  children: ReactNode;
};

const labels = reportLabels.en;
const weekdayLabelKeys = [
  "weekdaySunday",
  "weekdayMonday",
  "weekdayTuesday",
  "weekdayWednesday",
  "weekdayThursday",
  "weekdayFriday",
  "weekdaySaturday",
] as const;

function shiftDate(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function ReportShell({
  title,
  description,
  from,
  to,
  onRangeChange,
  initialPreset = "custom",
  loading = false,
  error = null,
  empty = false,
  children,
}: ReportShellProps) {
  const [preset, setPreset] = useState<ReportPreset>(initialPreset);
  const queryClient = useQueryClient();
  const settingsQuery = useQuery({
    queryKey: ["report-settings"],
    queryFn: getReportSettings,
  });
  const settingsMutation = useMutation({
    mutationFn: updateReportSettings,
    onSuccess: (settings) => {
      queryClient.setQueryData<ReportSettings>(["report-settings"], settings);
    },
  });
  const startWeekday = settingsQuery.data?.cycle_start_weekday;

  function applyPreset(nextPreset: ReportPreset) {
    if (nextPreset === "custom") {
      setPreset("custom");
      return;
    }
    const today = businessToday();
    let range: ReportRange;
    if (nextPreset === "today") {
      range = { from: today, to: today };
    } else if (nextPreset === "yesterday") {
      const yesterday = shiftDate(today, -1);
      range = { from: yesterday, to: yesterday };
    } else if (nextPreset === "this-cycle" && startWeekday !== undefined) {
      range = getSixDayCycle(today, startWeekday);
    } else if (nextPreset === "last-cycle" && startWeekday !== undefined) {
      range = getPreviousSixDayCycle(today, startWeekday);
    } else {
      return;
    }
    setPreset(nextPreset);
    onRangeChange(range);
  }

  function updateDateRange(next: ReportRange) {
    setPreset("custom");
    onRangeChange(next);
  }

  const presetButtons: { key: ReportPreset; label: ReactNode; disabled?: boolean }[] = [
    { key: "today", label: <Bi k="date.today" layout="stacked" /> },
    { key: "yesterday", label: <Bi k="date.yesterday" layout="stacked" /> },
    {
      key: "this-cycle",
      label: labels.thisCycle,
      disabled: startWeekday === undefined,
    },
    {
      key: "last-cycle",
      label: labels.lastCycle,
      disabled: startWeekday === undefined,
    },
    { key: "custom", label: labels.custom },
  ];

  return (
    <div className="report-shell space-y-4">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-sm text-zinc-500">{description}</p>}
      </header>

      <section className="report-print-hide space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap gap-2" aria-label={labels.datePresets}>
          {presetButtons.map((item) => (
            <button
              key={item.key}
              type="button"
              disabled={item.disabled}
              aria-pressed={preset === item.key}
              className={`rounded-md border px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50 ${
                preset === item.key
                  ? "border-emerald-700 bg-emerald-700 text-white"
                  : "border-zinc-300 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
              }`}
              onClick={() => applyPreset(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1 text-sm">
            <span><Bi k="report.dateFrom" /></span>
            <input
              type="date"
              value={from}
              className="rounded-md border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700"
              onChange={(event) =>
                updateDateRange({ from: event.target.value, to })
              }
            />
          </label>
          <label className="grid gap-1 text-sm">
            <span><Bi k="report.dateTo" /></span>
            <input
              type="date"
              value={to}
              className="rounded-md border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700"
              onChange={(event) =>
                updateDateRange({ from, to: event.target.value })
              }
            />
          </label>
          <label className="grid gap-1 text-sm">
            <span>{labels.cycleStartWeekday}</span>
            <select
              value={startWeekday ?? 1}
              disabled={
                settingsQuery.isPending || settingsQuery.isError ||
                settingsMutation.isPending
              }
              className="rounded-md border border-zinc-300 bg-transparent px-3 py-2 disabled:opacity-50 dark:border-zinc-700"
              onChange={(event) =>
                settingsMutation.mutate(Number(event.target.value))
              }
            >
              {weekdayLabelKeys.map((key, index) => (
                <option key={key} value={index}>
                  {labels[key]}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap items-end gap-2">
            <button
              type="button"
              className="rounded-md border border-zinc-300 px-3 py-2 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              onClick={() => window.print()}
            >
              <Bi k="report.print" layout="stacked" />
            </button>
            <button
              type="button"
              title={labels.pdfHint}
              className="rounded-md border border-zinc-300 px-3 py-2 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
              onClick={() => window.print()}
            >
              <Bi k="report.download" layout="stacked" />
            </button>
          </div>
        </div>

        {settingsQuery.isError && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {settingsQuery.error instanceof Error
              ? settingsQuery.error.message
              : labels.settingsLoadError}
          </p>
        )}
        {settingsMutation.isPending && (
          <p role="status" className="text-sm text-zinc-500">
            {labels.savingSettings}
          </p>
        )}
        {settingsMutation.isError && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {settingsMutation.error instanceof Error
              ? settingsMutation.error.message
              : labels.settingsSaveError}
          </p>
        )}
      </section>

      <section className="report-shell-content space-y-4">
        {loading ? (
          <p role="status" className="rounded-lg border border-zinc-200 bg-white p-4 text-sm dark:border-zinc-800 dark:bg-zinc-900">
            <Bi k="state.loading" />
          </p>
        ) : error ? (
          <p role="alert" className="rounded-lg border border-red-200 bg-white p-4 text-sm text-red-700 dark:border-red-900 dark:bg-zinc-900 dark:text-red-400">
            {error}
          </p>
        ) : empty ? (
          <p className="rounded-lg border border-zinc-200 bg-white p-4 text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
            <Bi k="state.noRecords" />
          </p>
        ) : (
          children
        )}
      </section>
    </div>
  );
}
