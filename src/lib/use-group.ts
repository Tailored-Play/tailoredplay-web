"use client";

import { useSyncExternalStore } from "react";
import { ANY_GROUP, Group } from "@/lib/showcase";

const KEY = "tp_group";
const listeners = new Set<() => void>();
let current: Group | null = null;

function read(): Group {
  try {
    return { ...ANY_GROUP, ...JSON.parse(window.localStorage.getItem(KEY) ?? "{}") };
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

function setGroup(group: Group) {
  current = group;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(group));
  } catch {
    // The choice lasts until the page closes
  }
  listeners.forEach((listener) => listener());
}

/** The group from the last search on this device, also used by "Made for your group". */
export function useGroup() {
  const group = useSyncExternalStore(subscribe, () => (current ??= read()), () => ANY_GROUP);
  return { group, setGroup };
}
