import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { GameAccess } from "@/types/database";

function client() {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) throw new Error("Giving games needs the online database");
  return supabase;
}

/** Every game given to someone, for admins. */
export async function listGameAccess(): Promise<GameAccess[]> {
  const { data, error } = await client().rpc("admin_list_game_access");
  if (error) {
    throw new Error(error.code === "PGRST202" ? "This page needs database update 013." : error.message);
  }
  return (data ?? []) as GameAccess[];
}

/** Answers the person's name, or null when the game waits for that email to sign in. */
export async function giveGame(who: string, gameId: string): Promise<string | null> {
  const { data, error } = await client().rpc("admin_give_game", { p_who: who, p_game: gameId });
  if (error) throw new Error(error.code === "23514" ? "This email is not complete." : error.message);
  return data as string | null;
}

export async function takeGameBack({ game_id, user_id, email }: GameAccess): Promise<void> {
  const { error } = user_id
    ? await client().from("game_access").delete().eq("game_id", game_id).eq("user_id", user_id)
    : await client().from("game_access_waiting").delete().eq("game_id", game_id).eq("email", email ?? "");
  if (error) throw new Error(error.message);
}
