export const card =
  "rounded-2xl border border-border-main bg-surface shadow-[var(--shadow-card)]";

export const input =
  "min-h-10 min-w-0 w-full py-1.5 rounded-lg border border-border-main bg-surface px-3 text-sm text-foreground outline-none transition placeholder:text-text-secondary focus:border-primary-green focus:ring-4 focus:ring-[var(--ring)] disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-text-secondary";

export const label =
  "mb-1.5 block text-sm font-medium text-foreground/85";

const button =
  "app-button inline-flex min-h-9 max-w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-1 text-center text-sm font-semibold leading-5 transition active:translate-y-px disabled:cursor-not-allowed disabled:opacity-65";

export const btnPrimary =
  button + " border-transparent bg-primary-green text-white shadow-sm hover:bg-[#066448]";

export const btnSecondary =
  button + " border-border-main bg-surface text-foreground hover:bg-surface-muted";

export const btnGhost =
  button + " border-transparent text-text-secondary hover:bg-surface-muted hover:text-foreground";

export const btnDanger =
  button + " border-danger/40 bg-surface text-danger hover:bg-danger/5";

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}
