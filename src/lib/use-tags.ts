"use client";

import { useEffect, useState } from "react";
import { getTags } from "@/lib/store/platform-store";
import { Game, GameTag } from "@/types/database";

/** The tags that these games use, in order. Empty while loading, or without tags. */
export function useTags(games: Game[]): GameTag[] {
  const [tags, setTags] = useState<GameTag[]>([]);
  useEffect(() => {
    getTags().then(setTags, (err) => console.warn("[tags]", err));
  }, []);
  return tags.filter((tag) => games.some((game) => game.tags.includes(tag.slug)));
}
