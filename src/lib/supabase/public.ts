import { completeGame, SEED_GAMES } from "@/lib/games";
import { Game } from "@/types/database";

/** A published game, read on the server without a session. Never throws. */
export async function getPublicGame(slug: string): Promise<Game | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url?.startsWith("http") || !key) {
    return SEED_GAMES.find((g) => g.slug === slug) ?? null;
  }
  try {
    const response = await fetch(
      `${url}/rest/v1/games?select=*&is_published=eq.true&slug=eq.${encodeURIComponent(slug)}`,
      { headers: { apikey: key }, next: { revalidate: 300 } }
    );
    if (!response.ok) return null;
    const [row] = (await response.json()) as Game[];
    return row ? completeGame(row) : null;
  } catch {
    return null;
  }
}
