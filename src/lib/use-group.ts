"use client";

import { useEffect, useSyncExternalStore } from "react";
import { ANY_GROUP, Group, toGroup } from "@/lib/showcase";
import { getSavedGroup, saveGroup } from "@/lib/store/platform-store";
import { useAuth } from "@/providers/AuthProvider";

const KEY = "tp_group";
const SAVE_DELAY_MS = 800;
const listeners = new Set<() => void>();
let current: Group | null = null;
/** The account whose saved search is already here. */
let syncedId: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function read(): Group {
  try {
    return toGroup(JSON.parse(window.localStorage.getItem(KEY) ?? "null"));
  } catch {
    return ANY_GROUP;
  }
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const getGroup = () => (current ??= read());

function show(group: Group) {
  current = group;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(group));
  } catch {
    // The choice lasts until the page closes
  }
  listeners.forEach((listener) => listener());
}

/** The last search. It stays on this device, and follows an account to the others. */
export function useGroup() {
  const { profile } = useAuth();
  const accountId = profile && !profile.is_anonymous ? profile.id : null;
  const group = useSyncExternalStore(subscribe, getGroup, () => ANY_GROUP);

  useEffect(() => {
    if (!accountId || syncedId === accountId) return;
    syncedId = accountId;
    const before = getGroup();
    getSavedGroup(accountId).then(
      (saved) => {
        // A choice made while this was loading is the newer one
        if (getGroup() !== before) return;
        if (saved) show(toGroup(saved));
        else if (Object.values(before).some(Boolean)) void saveGroup(accountId, before);
      },
      (err) => console.warn("[group]", err)
    );
  }, [accountId]);

  const setGroup = (next: Group) => {
    show(next);
    if (!accountId) return;
    clearTimeout(timer);
    timer = setTimeout(() => void saveGroup(accountId, next), SAVE_DELAY_MS);
  };
  return { group, setGroup };
}
