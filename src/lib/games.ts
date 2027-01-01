import { MIN_PLAYERS } from "@/lib/game-sheet";
import { ChatRule, Game } from "@/types/database";
import type { Lang } from "@/lib/i18n";

export { MIN_PLAYERS };

const GAME_DEFAULTS = {
  tagline: "",
  how_to_play: "",
  translations: {},
  accent_color: "#2f5bff",
  screenshots: [] as string[],
  coming_soon: false,
  sort_order: 100,
  min_age: 10,
  experience: 1,
  play_style: "competitive" as const,
  best_age_from: 10,
  best_age_to: 99,
  even_players: false,
  needs_mute: false,
  chat_rules: [] as ChatRule[],
  tags: [] as string[],
};

/** The first game, for a site without a database. */
export const SEED_GAMES: Game[] = [
  {
    id: "11111111-1111-4111-8111-111111111101",
    slug: "abyssal-relics",
    title: "Abyssal Relics",
    tagline: "One air supply, one vault, too much treasure.",
    description:
      "Dive together, grab relics and get back to the submarine before the shared air runs out. Every relic you carry makes the way back harder.",
    how_to_play:
      "Play a card to choose how deep you dive.\nGrab the relic on your ledge, or leave it.\nEverything you carry uses more of the shared air.\nGet back to the submarine before the air runs out to keep your relics.",
    translations: {
      es: {
        tagline: "Un solo tanque de aire, una bóveda y demasiados tesoros.",
        description:
          "Buceen juntos, agarren reliquias y vuelvan al submarino antes de que se acabe el aire compartido. Cada reliquia que cargás hace más difícil la vuelta.",
        how_to_play:
          "Jugá una carta para elegir cuánto bajás.\nAgarrá la reliquia de tu cornisa o dejala.\nTodo lo que cargás gasta más aire del grupo.\nVolvé al submarino antes de que se acabe el aire para quedarte con tus reliquias.",
      },
    },
    accent_color: "#ff5c7a",
    thumbnail_url: "/art/abyssal-relics-cover.webp",
    screenshots: [
      "/art/abyssal-relics-1.webp",
      "/art/abyssal-relics-2.webp",
      "/art/abyssal-relics-3.webp",
    ],
    min_players: 2,
    max_players: 6,
    ideal_duration_mins: 10,
    min_age: 10,
    experience: 1,
    play_style: "competitive",
    best_age_from: 10,
    best_age_to: 99,
    even_players: false,
    needs_mute: false,
    chat_rules: [],
    tags: [],
    sync_type: "multiplayer_ngo",
    r2_base_url: "/builds/abyssal-relics",
    build_file_prefix: "Build",
    ads_mode: "inherit",
    is_published: true,
    coming_soon: false,
    sort_order: 10,
    created_at: "2026-12-27T00:00:00.000Z",
  },
];

/** Fills in what an older row lacks, so pages never meet a missing field. */
export function completeGame(row: Partial<Game> & { slug: string }): Game {
  const known = SEED_GAMES.find((g) => g.slug === row.slug);
  // A database without migration 005 has none of the page texts
  const texts =
    row.tagline === undefined && known
      ? {
          tagline: known.tagline,
          description: known.description,
          how_to_play: known.how_to_play,
          translations: known.translations,
          accent_color: known.accent_color,
          screenshots: known.screenshots,
        }
      : {};
  // Nor, without migration 006, who the game is for
  const audience =
    row.min_age === undefined && known
      ? {
          min_age: known.min_age,
          experience: known.experience,
          play_style: known.play_style,
        }
      : {};
  return {
    ...GAME_DEFAULTS,
    ...row,
    ...texts,
    ...audience,
    // Every game is for a group, also in a database without migration 006
    min_players: Math.max(MIN_PLAYERS, row.min_players ?? MIN_PLAYERS),
    thumbnail_url: row.thumbnail_url || known?.thumbnail_url || "",
  } as Game;
}

export const sortGames = (rows: Array<Partial<Game> & { slug: string }>) =>
  rows
    .map(completeGame)
    .sort(
      (a, b) =>
        a.sort_order - b.sort_order || b.created_at.localeCompare(a.created_at)
    );

/** Whether this visitor can host it: open to everyone, or given to them. */
export const isGameOpen = (game: Game) => Boolean(game.early_access) || !game.coming_soon;

/** Concept art for the waiting screen, 1920 x 1080, by slug. Without one the cover is shown. */
const WAITING_ART: Record<string, string> = {
  housemates: "/art/housemates-waiting.webp",
  sands: "/art/sands-waiting.webp",
};
export const waitingArt = (game: Game) => WAITING_ART[game.slug] ?? game.thumbnail_url;

/** The parts of a game that players read, in their language. */
export function gameText(game: Game, lang: Lang) {
  const own = lang === "es" ? game.translations?.es : undefined;
  return {
    tagline: own?.tagline || game.tagline,
    description: own?.description || game.description,
    steps: (own?.how_to_play || game.how_to_play)
      .split("\n")
      .map((step) => step.trim())
      .filter(Boolean),
  };
}

/** "4–8 players, even number", to show next to a game. */
export function playersText(game: Game, lang: Lang) {
  const range =
    game.min_players === game.max_players
      ? `${game.max_players}`
      : `${game.min_players}–${game.max_players}`;
  return lang === "es"
    ? `${range} jugadores${game.even_players ? ", número par" : ""}`
    : `${range} players${game.even_players ? ", even number" : ""}`;
}

/** Why this many people cannot play the game, or null when they can. */
export function sizeProblem(game: Game, players: number): "few" | "many" | "odd" | null {
  if (players < Math.max(MIN_PLAYERS, game.min_players)) return "few";
  if (players > game.max_players) return "many";
  return game.even_players && players % 2 === 1 ? "odd" : null;
}
