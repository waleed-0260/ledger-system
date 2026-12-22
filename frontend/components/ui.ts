export const card =
  "rounded-2xl border border-border-main bg-surface shadow-[var(--shadow-card)]";

export const input =
  "h-10 w-full rounded-xl border border-border-main bg-surface px-3 text-sm text-foreground outline-none transition placeholder:text-text-secondary/70 focus:border-primary-green focus:ring-4 focus:ring-[var(--ring)] disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-text-secondary";

export const label =
  "mb-1.5 block text-sm font-medium text-foreground/85";

export const btnPrimary =
  "inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-primary-green px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1b9168] active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50";

export const btnSecondary =
  "inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-border-main bg-surface px-4 text-sm font-semibold text-foreground transition hover:bg-surface-muted active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50";

export const btnGhost =
  "inline-flex items-center justify-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium text-text-secondary transition hover:bg-surface-muted hover:text-foreground";

export const btnDanger =
  "inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-danger/25 bg-surface px-4 text-sm font-semibold text-danger transition hover:bg-danger/5 disabled:cursor-not-allowed disabled:opacity-50";

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}
