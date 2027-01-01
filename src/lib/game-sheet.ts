import type { ChatRule, Game, GameTag, TagCategory } from "@/types/database";

// Shared by the admin page, the agent address and scripts/game.mjs, which runs this
// file directly in Node: import only types here, and keep it free of browser code.

/** No game starts with fewer people than this. */
export const MIN_PLAYERS = 2;

export const TAG_CATEGORIES: Record<TagCategory, string> = {
  type: "Type",
  mood: "Mood",
  activity: "What you do",
  occasion: "Good for",
};

/** What a site without a database starts with. Migration 007 has the same list. */
export const STARTER_TAGS: Array<Omit<GameTag, "id">> = (
  [
    ["cards", "Cards", "Cartas", "type", 10],
    ["board", "Board", "Tablero", "type", 20],
    ["puzzle", "Puzzle", "Rompecabezas", "type", 30],
    ["trivia", "Trivia", "Trivia", "type", 40],
    ["words", "Words", "Palabras", "type", 50],
    ["drawing", "Drawing", "Dibujo", "type", 60],
    ["action", "Action", "Acción", "type", 70],
    ["relaxed", "Relaxed", "Tranquilo", "mood", 10],
    ["tense", "Tense", "Tenso", "mood", 20],
    ["funny", "Funny", "Divertido", "mood", 30],
    ["chaotic", "Chaotic", "Caótico", "mood", 40],
    ["bluff", "Bluff", "Engañar", "activity", 10],
    ["negotiate", "Negotiate", "Negociar", "activity", 20],
    ["push-your-luck", "Push your luck", "Tentar la suerte", "activity", 30],
    ["deduce", "Deduce", "Deducir", "activity", 40],
    ["remember", "Remember", "Recordar", "activity", 50],
    ["react-fast", "React fast", "Reaccionar rápido", "activity", 60],
    ["talk-a-lot", "Talk a lot", "Hablar mucho", "activity", 70],
    ["icebreaker", "Breaking the ice", "Romper el hielo", "occasion", 10],
    ["quick-break", "Quick break", "Pausa corta", "occasion", 20],
    ["main-event", "Main event", "Plato fuerte", "occasion", 30],
  ] as Array<[string, string, string, TagCategory, number]>
).map(([slug, name, name_es, category, sort_order]) => ({ slug, name, name_es, category, sort_order }));

export const toSlug = (title: string) =>
  title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// -----------------------------------------------------------------------------
// The fields of a game that the loader changes
// -----------------------------------------------------------------------------

export type GameFields = Omit<Game, "id" | "created_at" | "is_published" | "early_access">;

/** Where a new game starts. */
export const NEW_GAME: GameFields = {
  slug: "",
  title: "",
  tagline: "",
  description: "",
  how_to_play: "",
  translations: {},
  accent_color: "#2450f0",
  thumbnail_url: "",
  screenshots: [],
  min_players: 2,
  max_players: 8,
  even_players: false,
  ideal_duration_mins: 15,
  min_age: 10,
  experience: 1,
  play_style: "competitive",
  best_age_from: 10,
  best_age_to: 99,
  needs_mute: false,
  chat_rules: [],
  tags: [],
  sync_type: "multiplayer_ngo",
  ads_mode: "inherit",
  r2_base_url: "",
  build_file_prefix: "Build",
  coming_soon: false,
  sort_order: 100,
};

type Check = (value: unknown) => string | null;
/** Control characters and broken emoji, which the database refuses. */
const UNSAVABLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff]/u;
/** Whether the database can keep a text. */
export const isSavable = (value: string) => !UNSAVABLE.test(value);
const text =
  (max: number): Check =>
  (v) =>
    typeof v !== "string"
      ? "must be text"
      : v.length > max
        ? `must have at most ${max} characters`
        : UNSAVABLE.test(v)
          ? "has hidden characters that cannot be saved"
          : null;
const whole =
  (min: number, max: number): Check =>
  (v) =>
    Number.isInteger(v) && (v as number) >= min && (v as number) <= max
      ? null
      : `must be a whole number from ${min} to ${max}`;
const oneOf =
  (...options: string[]): Check =>
  (v) =>
    options.includes(v as string) ? null : `must be one of: ${options.join(", ")}`;
const yesNo: Check = (v) => (typeof v === "boolean" ? null : "must be true or false");

/** Files on this site or on a secure address. Never a script or a data address, nor a way out of a folder. */
const isAddress = (v: unknown) =>
  typeof v === "string" && v.length <= 500 && !UNSAVABLE.test(v) && !/\.\.|%2e/i.test(v) && (/^https:\/\/[^\s"'<>]+$/.test(v) || /^\/(?!\/)[^\s"'<>\\]*$/.test(v));
const address: Check = (v) => (v === "" || isAddress(v) ? null : "must be a plain address that starts with https:// or /");

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const FIELD_CHECKS: Record<keyof GameFields, Check> = {
  slug: (v) =>
    typeof v === "string" && /^[a-z0-9-]{1,64}$/.test(v)
      ? null
      : "must have only small letters, numbers and hyphens (64 at most)",
  title: (v) => text(80)(v) ?? ((v as string).trim() ? null : "is missing"),
  tagline: text(160),
  description: text(2000),
  how_to_play: text(3000),
  translations: (v) => {
    if (!isObject(v) || Object.keys(v).some((key) => key !== "es")) return "can only have es";
    if (v.es === undefined) return null;
    if (!isObject(v.es)) return "must have texts inside es";
    for (const [key, value] of Object.entries(v.es)) {
      const max = new Map([["tagline", 160], ["description", 2000], ["how_to_play", 3000]]).get(key);
      const problem = max ? text(max)(value) : "is not a known text";
      if (problem) return `es.${key} ${problem}`;
    }
    return null;
  },
  accent_color: (v) =>
    typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? null : "must be a colour like #ff5c7a",
  thumbnail_url: address,
  screenshots: (v) =>
    Array.isArray(v) && v.length <= 12 && v.every(isAddress)
      ? null
      : "must be a list of up to 12 plain addresses that start with https:// or /",
  min_players: whole(MIN_PLAYERS, 100),
  max_players: whole(MIN_PLAYERS, 100),
  even_players: yesNo,
  ideal_duration_mins: whole(1, 600),
  min_age: whole(3, 18),
  experience: whole(1, 3),
  play_style: oneOf("competitive", "cooperative", "teams"),
  best_age_from: whole(3, 99),
  best_age_to: whole(3, 99),
  needs_mute: yesNo,
  chat_rules: (v) => checkChatRules(v)[0] ?? null,
  tags: (v) =>
    Array.isArray(v) && v.length <= 12 && v.every((tag) => typeof tag === "string")
      ? null
      : "must be a list of up to 12 tags",
  sync_type: oneOf("multiplayer_ngo", "synced_singleplayer"),
  ads_mode: oneOf("inherit", "force_on", "force_off"),
  r2_base_url: address,
  build_file_prefix: (v) =>
    typeof v === "string" && /^[a-zA-Z0-9_-]{1,60}$/.test(v) ? null : "must be a simple file name",
  coming_soon: yesNo,
  sort_order: whole(0, 100000),
};
export const GAME_FIELDS = Object.keys(FIELD_CHECKS) as Array<keyof GameFields>;

// -----------------------------------------------------------------------------
// Chat rules
// -----------------------------------------------------------------------------

export const CHAT_MOMENTS: Record<ChatRule["moment"], string> = {
  game: "The whole game",
  tutorial: "During the tutorial",
  after_tutorial: "After the tutorial",
  event: "When the game announces it",
};
export const CHAT_LIMITS: Record<ChatRule["limit"], string> = {
  free: "Talk freely",
  words: "A number of words each",
  silent: "No talking",
  custom: "My own rule",
};

/** What is wrong with a list of chat rules, in plain words. */
export function checkChatRules(rules: unknown): string[] {
  if (!Array.isArray(rules)) return ["must be a list of rules"];
  if (rules.length > 12) return ["can have at most 12 rules"];
  const problems: string[] = [];
  const seen = new Set<string>();
  const known = ["moment", "event", "limit", "words", "note", "note_es"];
  rules.forEach((rule: unknown, i) => {
    const say = (problem: string) => problems.push(`rule ${i + 1} ${problem}`);
    if (!isObject(rule)) return say("must have a moment and a limit");
    const extra = Object.keys(rule).filter((key) => !known.includes(key));
    if (extra.length) say(`has unknown parts: ${extra.join(", ")}`);
    if (!Object.keys(CHAT_MOMENTS).includes(rule.moment as string)) {
      return say(`needs a moment: ${Object.keys(CHAT_MOMENTS).join(", ")}`);
    }
    if (!Object.keys(CHAT_LIMITS).includes(rule.limit as string)) {
      return say(`needs a limit: ${Object.keys(CHAT_LIMITS).join(", ")}`);
    }
    if (rule.moment === "event") {
      if (typeof rule.event !== "string" || !/^[a-z0-9]+([-_][a-z0-9]+)*$/.test(rule.event) || rule.event.length > 40) {
        say("needs the name of the event the game announces, like vote or final-round");
      }
    } else if (rule.event !== undefined) say("can only name an event when its moment is event");
    if (rule.limit === "words") {
      const problem = whole(1, 100)(rule.words);
      if (problem) say(`words ${problem}`);
    } else if (rule.words !== undefined) say("can only count words when its limit is words");
    for (const key of ["note", "note_es"]) {
      const problem = rule[key] === undefined ? null : text(200)(rule[key]);
      if (problem) say(`${key} ${problem}`);
    }
    if (rule.limit === "custom" && !(typeof rule.note === "string" && rule.note.trim())) {
      say("needs a note with your own rule");
    }
    const moment = `${rule.moment} ${rule.event ?? ""}`;
    if (seen.has(moment)) say("repeats a moment that already has a rule");
    seen.add(moment);
  });
  return problems;
}

// -----------------------------------------------------------------------------
// Checks
// -----------------------------------------------------------------------------

/** What is wrong with some fields of a game. Fields that are left out are fine. */
export function checkFields(fields: Record<string, unknown>, knownTags?: string[]): string[] {
  const problems: string[] = [];
  for (const [key, value] of Object.entries(fields)) {
    const check = Object.hasOwn(FIELD_CHECKS, key) ? FIELD_CHECKS[key as keyof GameFields] : null;
    if (!check) problems.push(`${key} is not a field of a game`);
    else if (key === "chat_rules") problems.push(...checkChatRules(value).map((p) => `chat_rules: ${p}`));
    else {
      const problem = check(value);
      if (problem) problems.push(`${key} ${problem}`);
    }
  }
  if (knownTags && Array.isArray(fields.tags)) {
    const unknown = fields.tags.filter((tag) => !knownTags.includes(tag as string));
    if (unknown.length) problems.push(`tags has unknown tags: ${unknown.join(", ")}`);
  }
  return problems;
}

/** What is wrong with a whole game, also between its fields. */
export function checkGame(game: GameFields, knownTags?: string[]): string[] {
  const fields = Object.fromEntries(GAME_FIELDS.map((key) => [key, game[key]]));
  const problems = checkFields(fields, knownTags);
  if (game.max_players < game.min_players) problems.push("max_players must be at least min_players");
  if (game.even_players && (game.min_players % 2 || game.max_players % 2)) {
    problems.push("min_players and max_players must be even when even_players is true");
  }
  if (game.best_age_to < game.best_age_from) problems.push("best_age_to must be at least best_age_from");
  return problems;
}

/** What a game still lacks. Nothing in `needed` may be missing when it is published. */
export function missingParts(game: GameFields): { needed: string[]; nice: string[] } {
  const es = game.translations.es ?? {};
  const list = (...parts: Array<[boolean, string]>) =>
    parts.filter(([isMissing]) => isMissing).map(([, name]) => name);
  return {
    needed: list(
      [!game.title.trim(), "a name"],
      [!game.description.trim(), "a description"],
      [!game.thumbnail_url, "a cover"],
      [!game.coming_soon && !game.r2_base_url, "a Unity build"],
      [!(game.min_players >= MIN_PLAYERS), "at least 2 players"]
    ),
    nice: list(
      [!game.tagline.trim(), "one line about it"],
      [!game.how_to_play.trim(), "how to play"],
      [game.screenshots.length === 0, "pictures for its page"],
      [game.tags.length === 0, "tags"],
      [
        (["tagline", "description", "how_to_play"] as const).some((key) => game[key].trim() && !es[key]?.trim()),
        "Spanish texts",
      ]
    ),
  };
}

// -----------------------------------------------------------------------------
// The game sheet: game.json in a pack
// -----------------------------------------------------------------------------

/** Files a sheet names, relative to the sheet. */
export interface SheetFiles {
  cover?: string;
  pictures?: string[];
}
export interface Sheet {
  fields: Partial<GameFields>;
  files: SheetFiles;
  problems: string[];
}

// These have a simpler name in the sheet, or come from uploading
const RENAMED: Record<string, string> = {
  translations: "es",
  thumbnail_url: "cover",
  screenshots: "pictures",
  r2_base_url: "the build files in the pack",
  build_file_prefix: "the build files in the pack",
};

const joinSteps = (value: unknown) =>
  Array.isArray(value) && value.every((step) => typeof step === "string") ? value.join("\n") : value;
const isPicture = (name: string) => /\.(png|jpe?g|webp)$/i.test(name);

/** Turns a game.json into fields of a game, and says everything that is wrong with it. */
export function readSheet(sheet: unknown, knownTags?: string[]): Sheet {
  if (!isObject(sheet)) return { fields: {}, files: {}, problems: ["The sheet must be a JSON object"] };
  const { cover, pictures, es, ...rest } = sheet;
  const problems: string[] = [];
  const files: SheetFiles = {};
  const fields: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(rest)) {
    if (key === "__proto__") problems.push("__proto__ is not a field of a game");
    else if (Object.hasOwn(RENAMED, key)) problems.push(`${key} is not part of a sheet, use ${RENAMED[key]}`);
    else if (key === "is_published") problems.push("is_published is not part of a sheet: an admin publishes the game");
    else fields[key] = key === "how_to_play" ? joinSteps(value) : value;
  }
  if (es !== undefined) {
    fields.translations = {
      es: isObject(es) && "how_to_play" in es ? { ...es, how_to_play: joinSteps(es.how_to_play) } : es,
    };
  }

  const isFile = (value: unknown): value is string =>
    typeof value === "string" && !/^[\\/]|:/.test(value) && isPicture(value) && !value.split(/[\\/]/).includes("..");
  if (cover !== undefined) {
    if (isAddress(cover)) fields.thumbnail_url = cover;
    else if (isFile(cover)) files.cover = cover;
    else problems.push("cover must be a png, jpg or webp file in the pack, or an address");
  }
  if (pictures !== undefined) {
    if (!Array.isArray(pictures) || pictures.length > 12) problems.push("pictures must be a list of up to 12 pictures");
    else if (pictures.every(isAddress)) fields.screenshots = pictures;
    else if (pictures.every((p) => isAddress(p) || isFile(p))) files.pictures = pictures;
    else problems.push("pictures must be png, jpg or webp files in the pack, or addresses");
  }

  if (fields.slug === undefined) problems.push("slug is missing");
  problems.push(...checkFields(fields, knownTags));
  return { fields: fields as Partial<GameFields>, files, problems };
}

/** The sheet of a game, to change it and load it again. */
export function toSheet(game: GameFields): Record<string, unknown> {
  const steps = (value: string) => value.split("\n").map((s) => s.trim()).filter(Boolean);
  const es = game.translations.es;
  return {
    slug: game.slug,
    title: game.title,
    tagline: game.tagline,
    description: game.description,
    how_to_play: steps(game.how_to_play),
    ...(es && { es: { ...es, ...(es.how_to_play !== undefined && { how_to_play: steps(es.how_to_play) }) } }),
    tags: game.tags,
    min_players: game.min_players,
    max_players: game.max_players,
    even_players: game.even_players,
    ideal_duration_mins: game.ideal_duration_mins,
    min_age: game.min_age,
    best_age_from: game.best_age_from,
    best_age_to: game.best_age_to,
    experience: game.experience,
    play_style: game.play_style,
    needs_mute: game.needs_mute,
    chat_rules: game.chat_rules,
    accent_color: game.accent_color,
    cover: game.thumbnail_url || undefined,
    pictures: game.screenshots,
    sync_type: game.sync_type,
    ads_mode: game.ads_mode,
    coming_soon: game.coming_soon,
    sort_order: game.sort_order,
  };
}

/** Puts new fields over a game. A Spanish text that is left out stays. */
export function applyFields<T extends GameFields>(game: T, fields: Partial<GameFields>): T {
  return {
    ...game,
    ...fields,
    translations: fields.translations
      ? { es: { ...game.translations.es, ...fields.translations.es } }
      : game.translations,
  };
}

/** Compares values as they are stored, whatever the order of their parts. */
const plain = (value: unknown): string =>
  JSON.stringify(value, (_, v) =>
    isObject(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v
  );

/** The fields that differ, so saving never touches the others. */
export function changedFields(before: GameFields, after: GameFields): Array<keyof GameFields> {
  return GAME_FIELDS.filter((key) => plain(before[key]) !== plain(after[key]));
}

/** Only what is new in some fields, so a draft that waits cannot bring back older values of the rest. */
export function onlyChanges(before: GameFields, fields: Partial<GameFields>): Partial<GameFields> {
  const changed = changedFields(before, applyFields(before, fields));
  const kept = Object.fromEntries(
    Object.entries(fields).filter(([key]) => key === "slug" || changed.includes(key as keyof GameFields))
  ) as Partial<GameFields>;
  if (kept.translations) {
    const old: Record<string, string | undefined> = { ...before.translations.es };
    const es = Object.entries(kept.translations.es ?? {}).filter(([key, value]) => value !== old[key]);
    kept.translations = { es: Object.fromEntries(es) };
  }
  return kept;
}

/** What two people changed in different ways since `base`, so neither undoes the other unseen. */
export function conflicts(base: GameFields, mine: Partial<GameFields>, theirs: GameFields): string[] {
  const parts = (fields: Partial<GameFields>) => {
    const { translations, ...rest } = onlyChanges(base, fields);
    return { ...rest, ...Object.fromEntries(Object.entries(translations?.es ?? {}).map(([k, v]) => [`es.${k}`, v])) };
  };
  const [a, b] = [parts(mine), parts(theirs)] as Array<Record<string, unknown>>;
  return Object.keys(a).filter((key) => key in b && plain(a[key]) !== plain(b[key]));
}
