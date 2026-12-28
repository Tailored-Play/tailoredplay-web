import { Game, PlayStyle } from "@/types/database";

/** The rows, the finder and line-ups stay hidden until this many games can be played. */
export const SHOWCASE_MIN_GAMES = 8;
/** Time to talk, read the rules and load the next game. */
export const MINUTES_BETWEEN = 2;

export const isShowcaseOpen = (games: Game[] | null) =>
  (games ?? []).filter((g) => !g.coming_soon).length >= SHOWCASE_MIN_GAMES;

/** What the visitor and everyone else play. Lists of game ids. */
export interface Shelf {
  top: string[];
  /** Every game this person played, the most played first. */
  mine: string[];
  /** Null where favorites cannot be saved. */
  favorites: string[] | null;
  usual_players: number | null;
}
export const EMPTY_SHELF: Shelf = { top: [], mine: [], favorites: null, usual_players: null };

/** The group that wants to play. Null means "any". */
export interface Group {
  players: number | null;
  /** 1: new to games, 2: played a few, 3: plays often. */
  experience: number | null;
  /** Age of the youngest player. */
  age: number | null;
  minutes: number | null;
  style: PlayStyle | null;
}
export const ANY_GROUP: Group = {
  players: null,
  experience: null,
  age: null,
  minutes: null,
  style: null,
};

export const fitsGroup = (game: Game, group: Group) =>
  (!group.players ||
    (game.min_players <= group.players && group.players <= game.max_players)) &&
  (!group.experience || game.experience <= group.experience) &&
  (!group.age || game.min_age <= group.age) &&
  (!group.minutes || game.ideal_duration_mins <= group.minutes) &&
  (!group.style || game.play_style === group.style);

export const lineupMinutes = (games: Game[]) =>
  games.reduce((sum, g) => sum + g.ideal_duration_mins, 0) +
  Math.max(0, games.length - 1) * MINUTES_BETWEEN;

/** The same id and mix always give the same number from 0 to 1. */
function luck(id: string, mix: number) {
  let hash = 2166136261 ^ mix;
  for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  return ((hash ^ (hash >>> 13)) >>> 0) / 2 ** 32;
}

/**
 * Fills the time as fully as it can with different games, and never goes over.
 * Another `mix` gives another choice. Easy, short games open the session.
 */
export function buildLineup(
  games: Game[],
  minutes: number,
  mix = 0,
  liked: string[] = []
): Game[] {
  // Each game also takes one break. The last one needs none, hence the extra time.
  const room = minutes + MINUTES_BETWEEN;
  const best: Array<{ value: number; picks: Game[] }> = Array.from(
    { length: room + 1 },
    () => ({ value: 0, picks: [] })
  );
  for (const game of games) {
    const size = game.ideal_duration_mins + MINUTES_BETWEEN;
    // Time used counts the most. Luck and favorites choose between equal fits.
    const value = size + luck(game.id, mix) * 5 + (liked.includes(game.id) ? 2 : 0);
    for (let time = room; time >= size; time--) {
      const before = best[time - size];
      if (before.value + value > best[time].value) {
        best[time] = { value: before.value + value, picks: [...before.picks, game] };
      }
    }
  }
  return best[room].picks.sort(
    (a, b) => a.experience - b.experience || a.ideal_duration_mins - b.ideal_duration_mins
  );
}

/** The next game of a party's line-up: the first one nobody has played yet. */
export function nextInLineup(
  lineup: Game[],
  playedIds: Iterable<string>,
  currentId: string | null
): Game | null {
  const done = new Set(playedIds);
  return lineup.find((g) => g.id !== currentId && !done.has(g.id)) ?? null;
}

export interface GameRow {
  key: "top" | "fits" | "favorites" | "mine" | "new";
  games: Game[];
}

/** The rows of the showcase. A row without enough to show is left out. */
export function showcaseRows(games: Game[], shelf: Shelf, group: Group): GameRow[] {
  const ready = games.filter((g) => !g.coming_soon);
  const pick = (ids: string[]) =>
    ids.flatMap((id) => ready.find((g) => g.id === id) ?? []);
  const usual = { ...group, players: group.players ?? shelf.usual_players };
  const hasUsual = Object.values(usual).some(Boolean);

  const rows: GameRow[] = [
    { key: "top", games: pick(shelf.top) },
    {
      key: "fits",
      games: hasUsual
        ? ready.filter((g) => !shelf.mine.includes(g.id) && fitsGroup(g, usual))
        : [],
    },
    { key: "favorites", games: pick(shelf.favorites ?? []) },
    { key: "mine", games: pick(shelf.mine).slice(0, 10) },
    {
      key: "new",
      games: [...ready]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 8),
    },
  ];
  return rows.filter((row) => row.games.length >= (row.key === "top" ? 3 : 1));
}

