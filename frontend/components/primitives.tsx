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
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && (
          <p className="mt-1 text-sm text-zinc-500">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const PILL_TONES = {
  success:
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  muted: "bg-zinc-200 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300",
  danger: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300",
  warning:
    "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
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
      className={`${card} block p-5 transition hover:border-emerald-400`}
    >
      <h2 className="text-sm font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-zinc-500">{description}</p>
    </Link>
  );
}
