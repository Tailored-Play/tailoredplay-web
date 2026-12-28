import { completeGame, SEED_GAMES } from "@/lib/games";
import { Game } from "@/types/database";

/** Published games, read on the server without a session. Never throws. */
export async function listPublicGames(slug?: string): Promise<Game[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url?.startsWith("http") || !key) {
    return SEED_GAMES.filter((g) => g.is_published && (!slug || g.slug === slug));
  }
  try {
    const only = slug ? `&slug=eq.${encodeURIComponent(slug)}` : "";
    const response = await fetch(`${url}/rest/v1/games?select=*&is_published=eq.true${only}`, {
      headers: { apikey: key },
      next: { revalidate: 300 },
    });
    return response.ok ? ((await response.json()) as Game[]).map(completeGame) : [];
  } catch {
    return [];
  }
}

export async function getPublicGame(slug: string): Promise<Game | null> {
  return (await listPublicGames(slug))[0] ?? null;
}
