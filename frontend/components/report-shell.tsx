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
  | "last-seven-days"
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
  const invalid = !!from && !!to && from > to;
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
    } else if (nextPreset === "last-seven-days") {
      range = { from: shiftDate(today, -6), to: today };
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
    { key: "last-seven-days", label: "Last 7 days" },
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
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-sm text-text-secondary">{description}</p>}
        <p className="hidden print:block">{from || "Start"} to {to || "Present"}</p>
        </div>
          <div className="report-print-hide grid grid-cols-2 gap-2 max-sm:w-full [&_.bi]:items-center [&_.bi-en]:whitespace-nowrap">
            <button
              type="button"
              className="flex items-center justify-center gap-1.5 rounded-lg px-1 sm:px-3 py-2 text-xs font-semibold border bg-surface hover:bg-surface-muted"
              onClick={() => window.print()}
            >
              <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6zM16 11h2"/></svg><Bi k="report.print" layout="stacked" />
            </button>
            <button
              type="button"
              title={labels.pdfHint}
              className="flex items-center justify-center gap-1.5 rounded-lg px-1 sm:px-3 py-2 text-xs font-semibold bg-primary-green text-white hover:bg-emerald-800"
              onClick={() => window.print()}
            >
              <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg><Bi k="report.download" layout="stacked" />
            </button>
          </div>
      </header>

      <section className="report-print-hide space-y-3 rounded-xl border bg-surface p-3 shadow-sm sm:p-4">
        <div className="grid grid-cols-3 gap-1.5 md:grid-cols-6 [&_.bi]:items-center" aria-label={labels.datePresets}>
          {presetButtons.map((item) => (
            <button
              key={item.key}
              type="button"
              disabled={item.disabled}
              aria-pressed={preset === item.key}
              className={`flex items-center justify-center rounded-lg border px-1 py-2 text-xs font-semibold sm:text-sm disabled:cursor-not-allowed disabled:opacity-50 ${
                preset === item.key
                  ? "border-emerald-700 bg-emerald-700 text-white"
                  : "border-border-main bg-surface-muted text-foreground hover:bg-primary-green-soft"
              }`}
              onClick={() => applyPreset(item.key)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 max-sm:[&_.bi]:flex-col max-sm:[&_.bi-sep]:hidden">
          <label className="grid min-w-0 content-end gap-1 text-xs font-medium text-text-secondary">
            <span><Bi k="report.dateFrom" /></span>
            <input
              type="date"
              value={from}
              className="h-10 w-full min-w-0 rounded-lg border bg-surface px-2 text-sm text-foreground focus:ring-2 focus:ring-emerald-500 dark:border-zinc-700"
              onChange={(event) =>
                updateDateRange({ from: event.target.value, to })
              }
            />
          </label>
          <label className="grid min-w-0 content-end gap-1 text-xs font-medium text-text-secondary">
            <span><Bi k="report.dateTo" /></span>
            <input
              type="date"
              value={to}
              className="h-10 w-full min-w-0 rounded-lg border bg-surface px-2 text-sm text-foreground focus:ring-2 focus:ring-emerald-500 dark:border-zinc-700"
              onChange={(event) =>
                updateDateRange({ from, to: event.target.value })
              }
            />
          </label>
          <label className="col-span-2 grid min-w-0 content-end gap-1 text-xs font-medium text-text-secondary sm:col-span-1">
            <span>{labels.cycleStartWeekday}</span>
            <select
              value={startWeekday ?? 1}
              disabled={
                settingsQuery.isPending || settingsQuery.isError ||
                settingsMutation.isPending
              }
              className="h-10 w-full min-w-0 rounded-lg border bg-surface px-2 text-sm text-foreground focus:ring-2 focus:ring-emerald-500 disabled:opacity-50 dark:border-zinc-700"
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

        </div>

        {settingsQuery.isError && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {settingsQuery.error instanceof Error
              ? settingsQuery.error.message
              : labels.settingsLoadError}
          </p>
        )}
        {settingsMutation.isPending && (
          <p role="status" className="text-sm text-text-secondary">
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
        {invalid ? <p role="alert" className="rounded-xl border bg-surface p-4 text-danger">Choose an end date on or after the start date.</p> : loading ? (
          <p role="status" className="rounded-lg border border-zinc-200 bg-white p-4 text-sm dark:border-zinc-800 dark:bg-zinc-900">
            <Bi k="state.loading" />
          </p>
        ) : error ? (
          <p role="alert" className="rounded-lg border border-red-200 bg-white p-4 text-sm text-red-700 dark:border-red-900 dark:bg-zinc-900 dark:text-red-400">
            {error}
          </p>
        ) : empty ? (
          <p className="rounded-lg border border-zinc-200 bg-white p-4 text-sm text-text-secondary dark:border-zinc-800 dark:bg-zinc-900">
            <Bi k="state.noRecords" />
          </p>
        ) : (
          children
        )}
      </section>
    </div>
  );
}
