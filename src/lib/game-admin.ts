"use client";

import { changeLocalTags, getTags } from "@/lib/store/platform-store";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { GameDraft, GameTag } from "@/types/database";

const check = ({ error }: { error: { code?: string; message: string } | null }) => {
  if (error?.code === "23505") throw new Error("Another tag already uses this name");
  if (error) throw new Error(error.message);
};

/** Adds a tag, or changes the one with the same id. */
export async function saveTag(tag: Omit<GameTag, "id"> & { id?: string }): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    const { id, ...columns } = tag;
    check(
      id
        ? await supabase.from("game_tags").update(columns).eq("id", id)
        : await supabase.from("game_tags").insert(columns)
    );
    return;
  }
  changeLocalTags((tags, games) => {
    if (tags.some((t) => t.slug === tag.slug && t.id !== tag.id)) {
      throw new Error("Another tag already uses this name");
    }
    const saved = { ...tag, id: tag.id ?? crypto.randomUUID() };
    return {
      tags: tag.id ? tags.map((t) => (t.id === tag.id ? saved : t)) : [...tags, saved],
      games,
    };
  }, await getTags());
}

export async function deleteTag(tag: GameTag): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) return check(await supabase.from("game_tags").delete().eq("id", tag.id));
  changeLocalTags(
    (tags, games) => ({
      tags: tags.filter((t) => t.id !== tag.id),
      games: games.map((g) => ({ ...g, tags: g.tags.filter((slug) => slug !== tag.slug) })),
    }),
    await getTags()
  );
}

/** Every game with `from` gets `into`, and `from` disappears. */
export async function mergeTags(from: GameTag, into: GameTag): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    return check(await supabase.rpc("merge_game_tags", { p_from: from.id, p_into: into.id }));
  }
  changeLocalTags(
    (tags, games) => ({
      tags: tags.filter((t) => t.id !== from.id),
      games: games.map((g) => ({
        ...g,
        tags: [...new Set(g.tags.map((slug) => (slug === from.slug ? into.slug : slug)))],
      })),
    }),
    await getTags()
  );
}

/** What agents prepared, the newest first. Agents need a database, so there are none without it. */
export async function getDrafts(): Promise<GameDraft[]> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("game_drafts")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) console.warn("[drafts]", error.message);
  return data ?? [];
}

/** Only removes the draft that was looked at, not a newer one that arrived meanwhile. */
export async function discardDraft(draft: GameDraft): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return;
  check(
    await supabase
      .from("game_drafts")
      .delete()
      .eq("slug", draft.slug)
      .eq("created_at", draft.created_at)
  );
}
