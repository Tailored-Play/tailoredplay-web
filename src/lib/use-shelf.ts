"use client";

import { useEffect, useSyncExternalStore } from "react";
import { EMPTY_SHELF, Shelf } from "@/lib/showcase";
import { getShelf, setFavorite } from "@/lib/store/platform-store";
import { useAuth } from "@/providers/AuthProvider";

// One shelf for the whole page, so a heart changes in every row at once
let shelf: Shelf = EMPTY_SHELF;
const listeners = new Set<() => void>();
const change = (next: Shelf) => {
  shelf = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Reads the shelf again on every page that shows it. */
export function useShelf(): Shelf {
  const { profile } = useAuth();
  const userId = profile?.id;
  useEffect(() => {
    if (!userId) return;
    let isCurrent = true;
    getShelf(userId).then(
      (next) => isCurrent && change(next),
      (err) => console.error("[shelf]", err)
    );
    return () => {
      isCurrent = false;
    };
  }, [userId]);
  return useSyncExternalStore(subscribe, () => shelf, () => EMPTY_SHELF);
}

/** One game's heart. `canSave` is false where favorites are not available. */
export function useFavorite(gameId: string) {
  const { profile } = useAuth();
  const { favorites } = useSyncExternalStore(subscribe, () => shelf, () => EMPTY_SHELF);
  const isFavorite = favorites?.includes(gameId) ?? false;

  const toggle = async () => {
    if (!profile || !favorites) return;
    const show = (on: boolean) => {
      const others = (shelf.favorites ?? []).filter((id) => id !== gameId);
      change({ ...shelf, favorites: on ? [gameId, ...others] : others });
    };
    show(!isFavorite);
    try {
      await setFavorite(profile.id, gameId, !isFavorite);
    } catch (err) {
      console.error("[favorites]", err);
      show(isFavorite);
    }
  };
  return { canSave: Boolean(profile && favorites), isFavorite, toggle };
}
