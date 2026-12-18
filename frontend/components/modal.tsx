"use client";

import type { ReactNode } from "react";
import { biText } from "@/lib/i18n/bi";
import { card, cn } from "./ui";

const WIDTHS = {
  sm: "max-w-sm",
  md: "max-w-lg",
  lg: "max-w-xl",
  xl: "max-w-2xl",
};

export function Modal({
  open,
  title,
  ariaLabel,
  onClose,
  size = "md",
  bodyClassName,
  footer,
  children,
}: {
  open: boolean;
  title: ReactNode;
  ariaLabel?: string;
  onClose: () => void;
  size?: keyof typeof WIDTHS;
  bodyClassName?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel ?? (typeof title === "string" ? title : undefined)}
        className={cn(
          card,
          "mt-10 flex max-h-[calc(100vh-5rem)] w-full flex-col",
          WIDTHS[size]
        )}
      >
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3 dark:border-zinc-800">
          <h2 className="text-base font-semibold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2 py-1 text-sm text-zinc-500 transition hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label={biText("billpage.close")}
          >
            ✕
          </button>
        </div>
        <div className={cn("flex-1 overflow-y-auto p-5", bodyClassName)}>
          {children}
        </div>
        {footer && (
          <div className="flex justify-end gap-2 border-t border-zinc-200 px-5 py-3 dark:border-zinc-800">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
