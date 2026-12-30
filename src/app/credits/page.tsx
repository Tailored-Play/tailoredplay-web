import type { Metadata } from "next";
import { CreditsPage } from "@/components/games/CreditsPage";
import { listPublicGames } from "@/lib/supabase/public";

export const metadata: Metadata = {
  title: "Credits",
  description: "The artists and authors behind the pictures, sounds and fonts in our games.",
};
export const revalidate = 3600;

export default async function Page() {
  return <CreditsPage games={(await listPublicGames()).map(({ slug, title }) => ({ slug, title }))} />;
}
