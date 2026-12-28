import { sizeProblem } from "@/lib/games";
import { Game, PlayStyle } from "@/types/database";

/** The rows, the finder and queues stay hidden until this many games can be played. */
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
  /** The youngest and the oldest player. */
  ages: [number, number] | null;
  minutes: number | null;
  /** 1: some never play, 2: everyone plays a bit, 3: plays often. */
  experience: number | null;
  style: PlayStyle | null;
  /** Slugs. A game needs at least one of them. */
  tags: string[] | null;
}
export const ANY_GROUP: Group = {
  players: null,
  ages: null,
  minutes: null,
  experience: null,
  style: null,
  tags: null,
};

/** The biggest party a host can choose. */
export const MAX_PARTY = 24;
/** The stops of the sliders. Ages go by stage of life, and the last one is open. */
export const PLAYER_STOPS = Array.from({ length: MAX_PARTY - 1 }, (_, i) => i + 2);
export const MINUTE_STOPS = [10, 15, 20, 30, 45, 60, 75, 90, 120, 180];
export const AGE_STOPS = [6, 10, 13, 18, 25, 35, 45, 55, 65, 75];
export const OLDEST = 99;

/** Reads a saved search, which can come from an older version of the site. */
export function toGroup(saved: unknown): Group {
  const g = (saved ?? {}) as Partial<Record<keyof Group, unknown>>;
  const number = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) ? value : null;
  const tags = Array.isArray(g.tags)
    ? g.tags.filter((tag): tag is string => typeof tag === "string").slice(0, 12)
    : [];
  const ages = Array.isArray(g.ages) ? g.ages.map(number) : [];
  return {
    players: number(g.players),
    ages: ages[0] && ages[1] && ages[0] <= ages[1] ? [ages[0], ages[1]] : null,
    minutes: number(g.minutes),
    experience: number(g.experience),
    style: (["competitive", "cooperative", "teams"] as const).find((s) => s === g.style) ?? null,
    tags: tags.length ? tags : null,
  };
}

/** From 0 to 1: how much of the group's ages feel at home with the game. */
export function ageMatch(game: Game, ages: Group["ages"]) {
  if (!ages) return 1;
  const shared =
    Math.min(ages[1], game.best_age_to) - Math.max(ages[0], game.best_age_from) + 1;
  return Math.max(0, shared) / (ages[1] - ages[0] + 1);
}

const tagMatch = (game: Game, group: Group) =>
  group.tags?.filter((tag) => game.tags.includes(tag)).length ?? 0;

export const fitsGroup = (game: Game, group: Group) =>
  (!group.players ||
    sizeProblem(game, group.players) === null) &&
  // Suitable for the youngest, and at least part of the group knows its world
  (!group.ages || (game.min_age <= group.ages[0] && ageMatch(game, group.ages) > 0)) &&
  (!group.minutes || game.ideal_duration_mins <= group.minutes) &&
  (!group.experience || game.experience <= group.experience) &&
  (!group.style || game.play_style === group.style) &&
  (!group.tags || tagMatch(game, group) > 0);

/** The games that fit: most of the chosen tags first, then closest to the group's ages. */
export function gamesForGroup(games: Game[], saved: Group) {
  // A saved search can name a tag that no game uses any more
  const tags = saved.tags?.filter((tag) => games.some((game) => game.tags.includes(tag)));
  const group = { ...saved, tags: tags?.length ? tags : null };
  return games
    .filter((game) => fitsGroup(game, group))
    .sort(
      (a, b) =>
        tagMatch(b, group) - tagMatch(a, group) ||
        ageMatch(b, group.ages) - ageMatch(a, group.ages)
    );
}

export const queueMinutes = (games: Game[]) =>
  games.reduce((sum, g) => sum + g.ideal_duration_mins, 0) +
  Math.max(0, games.length - 1) * MINUTES_BETWEEN;

/** The same id and mix always give the same number from 0 to 1. */
function luck(id: string, mix: number) {
  let hash = 2166136261 ^ mix;
  for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  return ((hash ^ (hash >>> 13)) >>> 0) / 2 ** 32;
}

/** How much a game appeals to this person, before luck. */
function appeal(game: Game, shelf: Shelf, ages: Group["ages"]) {
  return (
    (shelf.favorites?.includes(game.id) ? 3 : 0) +
    (shelf.mine.slice(0, 5).includes(game.id) ? 2 : 0) +
    (shelf.top.includes(game.id) ? 2 : 0) +
    ageMatch(game, ages) * 2
  );
}

/** Popular or recent games that this person has not played. */
function freshGames(games: Game[], shelf: Shelf) {
  const newest = [...games]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 5);
  return games.filter(
    (g) => !shelf.mine.includes(g.id) && (shelf.top.includes(g.id) || newest.includes(g))
  );
}

/** Without a time, a queue is about this long. */
export const USUAL_MINUTES = 45;

/**
 * A queue for the group: it fills the time, leans on what the person likes, and
 * always tries to include one popular or recent game they have not played.
 * Another `mix` gives another choice. Easy, short games open the session.
 */
export function buildQueue(games: Game[], group: Group, shelf: Shelf, mix: number): Game[] {
  const minutes = group.minutes ?? USUAL_MINUTES;
  const fitting = games.filter((g) => g.ideal_duration_mins <= minutes);
  const [fresh] = freshGames(fitting, shelf).sort(
    (a, b) => luck(b.id, mix) - luck(a.id, mix)
  );
  const start = fresh ? [fresh] : [];
  const rest = minutes - (fresh ? fresh.ideal_duration_mins + MINUTES_BETWEEN : 0);
  return [
    ...start,
    ...fillTime(
      fitting.filter((g) => g !== fresh),
      rest,
      (g) => luck(g.id, mix) * 5 + appeal(g, shelf, group.ages)
    ),
  ].sort(
    (a, b) => a.experience - b.experience || a.ideal_duration_mins - b.ideal_duration_mins
  );
}

/** Uses as much of the time as it can with different games, and never goes over. */
function fillTime(games: Game[], minutes: number, bonus: (game: Game) => number): Game[] {
  // Each game also takes one break. The last one needs none, hence the extra time.
  const room = Math.max(0, minutes + MINUTES_BETWEEN);
  const best: Array<{ value: number; picks: Game[] }> = Array.from(
    { length: room + 1 },
    () => ({ value: 0, picks: [] })
  );
  for (const game of games) {
    const size = game.ideal_duration_mins + MINUTES_BETWEEN;
    // Time used counts the most. Taste and luck choose between similar fits.
    const value = size + bonus(game);
    for (let time = room; time >= size; time--) {
      const before = best[time - size];
      if (before.value + value > best[time].value) {
        best[time] = { value: before.value + value, picks: [...before.picks, game] };
      }
    }
  }
  return best[room].picks;
}

/** One game by chance, leaning on what the person likes. */
export function pickRandom(games: Game[], shelf: Shelf, avoid: string[] = []): Game | null {
  const open = games.filter((g) => !avoid.includes(g.id));
  const pool = open.length ? open : games;
  const weights = pool.map((g) => 2 + appeal(g, shelf, null));
  let ticket = Math.random() * weights.reduce((sum, w) => sum + w, 0);
  return pool.find((_, i) => (ticket -= weights[i]) < 0) ?? pool[pool.length - 1] ?? null;
}

/** Moves one place up (-1) or down (1). */
export function moveItem<T>(list: T[], index: number, by: -1 | 1): T[] {
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(index + by, 0, item);
  return next;
}

/** The next game of a party's queue: the first one nobody has played yet. */
export function nextInQueue(
  queue: Game[],
  playedIds: Iterable<string>,
  currentId: string | null
): Game | null {
  const done = new Set(playedIds);
  return queue.find((g) => g.id !== currentId && !done.has(g.id)) ?? null;
}

export interface GameRow {
  key: "top" | "fits" | "favorites" | "mine" | "new";
  games: Game[];
}

/** The tabs of the showcase, in order. One without enough to show is left out. */
export function showcaseRows(games: Game[], shelf: Shelf, group: Group): GameRow[] {
  const ready = games.filter((g) => !g.coming_soon);
  const pick = (ids: string[]) =>
    ids.flatMap((id) => ready.find((g) => g.id === id) ?? []);
  const usual = { ...group, players: group.players ?? shelf.usual_players };
  const hasUsual = Object.values(usual).some(Boolean);

  const rows: GameRow[] = [
    { key: "top", games: pick(shelf.top) },
    {
      key: "new",
      games: [...ready]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 8),
    },
    {
      key: "fits",
      games: hasUsual
        ? gamesForGroup(ready, usual).filter((g) => !shelf.mine.includes(g.id))
        : [],
    },
    { key: "favorites", games: pick(shelf.favorites ?? []) },
    { key: "mine", games: pick(shelf.mine).slice(0, 10) },
  ];
  return rows.filter((row) => row.games.length >= (row.key === "top" ? 3 : 1));
}

