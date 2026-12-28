import type { Metadata } from "next";
import { GamePage } from "@/components/games/GamePage";
import { getPublicGame } from "@/lib/supabase/public";

type Props = { params: Promise<{ slug: string }> };

/** Gives a shared link the game's own name and picture. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const game = await getPublicGame(slug);
  if (!game) return { title: "Games" };
  return {
    title: game.title,
    description: game.description,
    openGraph: {
      title: game.title,
      description: game.description,
      images: game.thumbnail_url ? [game.thumbnail_url] : undefined,
    },
  };
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  return <GamePage slug={slug} />;
}
