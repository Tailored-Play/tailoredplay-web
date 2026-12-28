"use client";

import { Heart } from "lucide-react";
import { useLang } from "@/lib/i18n";
import { useFavorite } from "@/lib/use-shelf";
import { Game } from "@/types/database";

/** Sits on a game's picture. Shows nothing where favorites cannot be saved. */
export function FavoriteButton({ game, className = "" }: { game: Game; className?: string }) {
  const { t } = useLang();
  const { canSave, isFavorite, toggle } = useFavorite(game.id);
  if (!canSave) return null;
  return (
    <button
      type="button"
      aria-pressed={isFavorite}
      onClick={() => void toggle()}
      className={`z-10 flex h-11 w-11 items-center justify-center rounded-full bg-night/85 text-white hover:bg-night ${className}`}
    >
      <Heart
        className={`h-5 w-5 ${isFavorite ? "fill-coral text-coral" : ""}`}
        aria-hidden="true"
      />
      <span className="sr-only">
        {t(`${game.title}, favorite`, `${game.title}, favorito`)}
      </span>
    </button>
  );
}
