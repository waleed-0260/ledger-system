"use client";

import { biText as screenText } from "@/lib/i18n/bi";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { NavLinks, getActiveNavLabel } from "./nav-links";
import { useTheme } from "./theme-provider";
import { Bi } from "@/lib/i18n/bi";
import { btnGhost, btnPrimary, btnSecondary, cn } from "./ui";

function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggle } = useTheme();
  return (
    <button type="button" onClick={toggle} className={cn(btnSecondary, "size-10 shrink-0 px-0!", className)} aria-label={screenText("screen.toggleTheme")} title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}>
      {theme === "dark" ? (
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M4.22 4.22l1.77 1.77M17.01 17.01l1.77 1.77M2 12h2.5M19.5 12H22M4.22 19.78l1.77-1.77M17.01 6.99l1.77-1.77"/></svg>
      ) : (
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M21 12.79A9 9 0 1 1 11.21 3c.2 0 .4 0 .6.02A7 7 0 0 0 21 12.17c0 .21.01.41 0 .62z"/></svg>
      )}
    </button>
  );
}

function Brand({ collapsed }: { collapsed?: boolean }) {
  return (
    <Link href="/" className={cn("flex items-center gap-3 overflow-hidden", collapsed && "justify-center")}>
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-green text-sm font-bold text-white shadow-sm">TA</div>
      {!collapsed && (
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-white">{screenText("navx.brand")}</div>
          <div className="text-xs text-sidebar-muted">{screenText("screen.accountsOperations")}</div>
        </div>
      )}
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    try { return window.localStorage.getItem("ta-sidebar-collapsed") === "1"; } catch { return false; }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [prevPath, setPrevPath] = useState(pathname);
  if (prevPath !== pathname) {
    setPrevPath(pathname);
    if (mobileOpen) setMobileOpen(false);
  }
  const toggleCollapsed = () => setCollapsed((v) => { const n = !v; try { window.localStorage.setItem("ta-sidebar-collapsed", n ? "1" : "0"); } catch {} return n; });

  return (
    <div className="min-h-screen bg-background">
      <div className="flex min-h-screen">
        <aside className={cn("print:hidden! sticky top-0 hidden h-screen shrink-0 flex-col border-r border-white/10 bg-sidebar text-sidebar-foreground lg:flex", collapsed ? "w-[88px]" : "w-[280px]")}>
          <div className={cn("flex min-h-[72px] py-2 items-center border-b border-white/10 px-5", collapsed && "justify-center px-3")}>
            <Brand collapsed={collapsed} />
          </div>
          <div className="flex-1 overflow-y-auto px-3 py-5">
            <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-white/5" />}>
              <NavLinks collapsed={collapsed} />
            </Suspense>
          </div>
          <div className={cn("border-t border-white/10 p-3", collapsed && "flex justify-center")}>
            <button type="button" onClick={toggleCollapsed} className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-sidebar-muted transition hover:bg-white/[0.06] hover:text-white", collapsed && "w-auto justify-center px-2")} aria-label={screenText("screen.toggleSidebar")}>
              <svg viewBox="0 0 24 24" className={cn("h-[18px] w-[18px] transition", collapsed && "rotate-180")} fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M15 18l-6-6 6-6"/></svg>
              {!collapsed && <span>{screenText("screen.collapseSidebar")}</span>}
            </button>
          </div>
        </aside>

        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button type="button" className="absolute inset-0 bg-[#101d2d]/45" aria-label={screenText("screen.closeMenu")} onClick={() => setMobileOpen(false)} />
            <aside className="absolute inset-y-0 left-0 flex w-[290px] max-w-[85vw] flex-col border-r border-white/10 bg-sidebar text-sidebar-foreground shadow-2xl">
              <div className="flex min-h-[72px] py-2 items-center justify-between border-b border-white/10 px-5">
                <Brand />
                <button type="button" className={cn(btnGhost, "text-white! hover:bg-white/10 hover:text-white")} onClick={() => setMobileOpen(false)} aria-label={screenText("screen.closeMenu")}>
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M6 6l12 12M18 6 6 18"/></svg>
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-3 py-5">
                <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-white/5" />}>
                  <NavLinks onNavigate={() => setMobileOpen(false)} />
                </Suspense>
              </div>
            </aside>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="print:hidden sticky top-0 z-30 border-b border-border-main/80 bg-background/90 backdrop-blur">
            <div className="flex min-h-[72px] py-2 items-center gap-3 px-4 sm:px-6">
              <button type="button" className={cn(btnSecondary, "size-10 shrink-0 px-0! lg:hidden")} onClick={() => setMobileOpen(true)} aria-label={screenText("screen.openMenu")}>
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
              </button>
              <div className="min-w-0">
                <div className="break-words text-sm font-semibold text-foreground sm:text-base">
                  <Suspense fallback={<span>{screenText("nav.dashboard")}</span>}>{/* active label uses pathname */}<ActiveTitle /></Suspense>
                </div>
                <div className="hidden text-xs text-text-secondary md:block">{screenText("screen.professionalAccountingWorkspaceForDailyMarketOperations")}</div>
              </div>
              <div className="ml-auto flex shrink-0 items-center gap-2">
                <ThemeToggle />
                <Link href="/transactions/new" className={cn(btnPrimary, "max-sm:hidden!")}>
                  <Bi k="navx.newTransaction" layout="inline" />
                </Link>
                <Link href="/transactions/new" className={cn(btnPrimary, "size-10 shrink-0 px-0! sm:hidden!")} aria-label={screenText("navx.newTransaction")}>
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 5v14M5 12h14"/></svg>
                </Link>
              </div>
            </div>
          </header>
          <main className="min-w-0 flex-1 px-4 py-4 sm:px-6 sm:py-6 print:p-0">
            <div className="mx-auto w-full max-w-[1600px]">{children}</div>
          </main>
        </div>
      </div>
    </div>
  );
}

function ActiveTitle() {
  const pathname = usePathname();
  return <>{getActiveNavLabel(pathname)}</>;
}
