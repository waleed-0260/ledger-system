"use client";

import { useState, useSyncExternalStore } from "react";

function subscribe() {
  return () => {};
}

function todayISO() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function useLocalDate() {
  // React reads the empty server snapshot during prerender and hydration.
  const today = useSyncExternalStore(subscribe, todayISO, () => "");
  const [date, setDate] = useState<string | undefined>(undefined);
  return [date ?? today, setDate] as const;
}
