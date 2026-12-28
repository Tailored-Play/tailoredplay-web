import type { Metadata } from "next";
import { GamesList } from "@/components/games/GamesList";

export const metadata: Metadata = {
  title: "Games",
  description: "Multiplayer browser games to play with your team, friends or family.",
};

export default function GamesPage() {
  return <GamesList />;
}
