"use client";

import Link from "next/link";
import { GameRows } from "@/components/games/GameRows";
import { SampleNote } from "@/components/games/SampleNote";
import { Spotlight } from "@/components/games/Spotlight";
import { useLang } from "@/lib/i18n";
import { showcaseRows } from "@/lib/showcase";
import { useGroup } from "@/lib/use-group";
import { useShelf } from "@/lib/use-shelf";
import { Game } from "@/types/database";

const ON_STAGE = 5;

/** The dark stage of the home page: one big game, then rows to browse. */
export function Showcase({ games }: { games: Game[] }) {
  const { t } = useLang();
  const { group } = useGroup();
  const rows = showcaseRows(games, useShelf(), group);
  const ready = games.filter((g) => !g.coming_soon);
  const top = rows.find((row) => row.key === "top")?.games ?? [];
  const stage = [...new Set([...top, ...ready])].slice(0, ON_STAGE);

  return (
    <section aria-labelledby="games-title" className="bg-ink py-16 text-white">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <h2 id="games-title" className="text-4xl sm:text-5xl">
            {t("What are we playing?", "¿A qué jugamos?")}
          </h2>
          <Link href="/games" className="btn btn-sun">
            {t("Find games for your group", "Buscá juegos para tu grupo")}
          </Link>
        </div>
        <SampleNote />
        <Spotlight games={stage} />
        <div className="mt-14">
          <GameRows rows={rows} />
        </div>
      </div>
    </section>
  );
}
