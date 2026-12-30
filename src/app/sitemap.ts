import type { MetadataRoute } from "next";
import { listPublicGames } from "@/lib/supabase/public";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const games = await listPublicGames();
  return [
    "",
    "/games",
    ...games.map((game) => `/games/${game.slug}`),
    "/passes",
    "/help",
    "/credits",
    "/contact",
    "/terms",
    "/privacy",
    "/refunds",
  ].map((path) => ({ url: site + path }));
}
