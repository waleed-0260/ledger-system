import Link from "next/link";
import type { ReactNode } from "react";
import { card, cn, label as labelClass } from "./ui";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 border-b border-border-main pb-5 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
        {description && (
          <p className="mt-1.5 max-w-3xl text-sm leading-6 text-text-secondary">{description}</p>
        )}
      </div>
      {actions && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const PILL_TONES = {
  success:
    "bg-primary-green/12 text-[#157a59] ring-1 ring-inset ring-primary-green/20 dark:text-[#7dd8b8]",
  muted: "bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10",
  danger: "bg-danger/10 text-danger ring-1 ring-inset ring-danger/20",
  warning:
    "bg-warning/12 text-[#a16207] ring-1 ring-inset ring-warning/25 dark:text-[#f3c97a]",
};

const PILL_SIZES = {
  sm: "px-2 py-0.5 text-xs font-medium",
  md: "px-3 py-1 text-sm font-semibold",
};

export function Pill({
  tone = "muted",
  size = "sm",
  className,
  children,
}: {
  tone?: keyof typeof PILL_TONES;
  size?: keyof typeof PILL_SIZES;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full",
        PILL_TONES[tone],
        PILL_SIZES[size],
        className
      )}
    >
      {children}
    </span>
  );
}

export function TableMessage({
  colSpan,
  tone = "muted",
  className,
  children,
}: {
  colSpan: number;
  tone?: "muted" | "danger";
  className?: string;
  children: ReactNode;
}) {
  return (
    <tr>
      <td
        colSpan={colSpan}
        className={
          className ?? (tone === "danger" ? "px-3 py-6 text-red-600" : "px-3 py-6 text-zinc-500")
        }
      >
        {children}
      </td>
    </tr>
  );
}

export function FormField({
  label,
  htmlFor,
  hint,
  className,
  children,
}: {
  label: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label className={labelClass} htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-zinc-500">{hint}</p>}
    </div>
  );
}

export function LinkCard({
  href,
  title,
  description,
}: {
  href: string;
  title: ReactNode;
  description: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={`${card} block p-5 transition hover:-translate-y-0.5 hover:border-primary-green/40 hover:shadow-md`}
    >
      <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      <p className="mt-1.5 text-sm leading-6 text-text-secondary">{description}</p>
    </Link>
  );
}
