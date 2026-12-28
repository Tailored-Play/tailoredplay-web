import { completeGame } from "@/lib/games";
import type { Shelf } from "@/lib/showcase";
import { Game, GameTranslation, PlayStyle } from "@/types/database";

/**
 * Made-up games, to try the showcase and the finder before there are enough real ones.
 * They need NEXT_PUBLIC_SAMPLE_GAMES=true and a site without a database, so visitors
 * can never meet them. Delete this file once the real catalog is long enough.
 */
export const HAS_SAMPLE_GAMES =
  process.env.NEXT_PUBLIC_SAMPLE_GAMES === "true" &&
  !process.env.NEXT_PUBLIC_SUPABASE_URL;

const times = (n: number, draw: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => draw(i)).join("");

const cover = (sky: string, ground: string, art: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice"><path fill="${sky}" d="M0 0h800v450H0z"/><path fill="${ground}" d="M0 340q200-50 400 0t400 0v110H0z"/>${art}</svg>`
  )}`;

type Sample = [
  slug: string,
  title: string,
  tagline: string,
  taglineEs: string,
  players: [number, number],
  minutes: number,
  age: number,
  experience: number,
  style: PlayStyle,
  accent: string,
  cover: string,
];

const madeUp = (): Sample[] => [
  [
    "mango-rush", "Mango Rush",
    "Catch the fruit your team shouts, and nothing else.",
    "Atrapá la fruta que grita tu equipo, y ninguna otra.",
    [3, 12], 5, 6, 1, "competitive", "#ff9f1c",
    cover("#ffd76a", "#2f9e58", times(7, (i) =>
      `<g transform="translate(${90 + i * 105} ${110 + ((i * 83) % 190)}) rotate(${i * 31 - 60})"><ellipse rx="46" ry="34" fill="#ff7a2f"/><ellipse cx="-10" cy="-10" rx="22" ry="13" fill="#ffb066"/><path d="M40-10q26-34 50-22-14 30-50 22" fill="#1e7a41"/></g>`)),
  ],
  [
    "paper-planes", "Paper Planes",
    "Fold it, throw it, and argue about the wind.",
    "Doblalo, tiralo y culpá al viento.",
    [2, 6], 8, 6, 1, "competitive", "#38a3ff",
    cover("#8fd0ff", "#eef7ff", times(4, (i) =>
      `<g transform="translate(${120 + i * 175} ${250 - ((i * 97) % 170)}) rotate(-14) scale(${1.5 - (i % 2) * 0.5})"><path d="M-70 10L80-40 10 50z" fill="#fff"/><path d="M80-40L-14 22 10 50z" fill="#c4d8ea"/><path d="M80-40L-14 22-8 54z" fill="#9fb9d1"/></g>`)),
  ],
  [
    "midnight-bakery", "Midnight Bakery",
    "One oven, five orders, and the town wakes up at six.",
    "Un horno, cinco pedidos y el pueblo se despierta a las seis.",
    [2, 5], 20, 10, 2, "cooperative", "#f4a259",
    cover("#2b2350", "#5a3b2e",
      `<circle cx="660" cy="90" r="42" fill="#ffe9a8"/><path d="M240 180h320v220H240z" fill="#8b4a3b"/><path d="M215 190h370l-40-80H255z" fill="#d9603b"/><path d="M320 400V300a80 80 0 0 1 160 0v100z" fill="#ffb347"/><path d="M345 400v-92a55 55 0 0 1 110 0v92z" fill="#ffe08a"/>${times(3, (i) => `<ellipse cx="${360 + i * 42}" cy="378" rx="24" ry="16" fill="#b5652a"/>`)}`),
  ],
  [
    "signal-lost", "Signal Lost",
    "Two crews, one radio, and somebody on it is lying.",
    "Dos equipos, una radio y alguien que miente.",
    [4, 10], 25, 13, 2, "teams", "#4ee0b5",
    cover("#0b1f33", "#12334a",
      `<path d="M392 120h16l46 280H346z" fill="#d6e4ee"/><path d="M372 260h56M362 330h76" stroke="#0b1f33" stroke-width="10"/><circle cx="400" cy="110" r="18" fill="#ff5470"/>${times(4, (i) => `<path d="M${330 - i * 45} ${60 - i * 22}q-${26 + i * 8} ${50 + i * 22} 0 ${100 + i * 44}M${470 + i * 45} ${60 - i * 22}q${26 + i * 8} ${50 + i * 22} 0 ${100 + i * 44}" stroke="#4ee0b5" stroke-width="9" fill="none" opacity="${1 - i * 0.22}"/>`)}`),
  ],
  [
    "tiny-monarchs", "Tiny Monarchs",
    "Rule a kingdom the size of a table. Your neighbors want it.",
    "Gobernás un reino del tamaño de una mesa. Tus vecinos lo quieren.",
    [3, 6], 40, 13, 3, "competitive", "#c86bfa",
    cover("#7a4fd0", "#58b368", times(3, (i) =>
      `<g transform="translate(${190 + i * 210} ${250 + (i % 2) * 30})"><path d="M-70 110V-10h30v20h25v-20h30v20h25v-20h30v120z" fill="${["#ffd166", "#f4f1ff", "#ff8fa3"][i]}"/><path d="M-20 110V70a20 20 0 0 1 40 0v40z" fill="#33215e"/><path d="M0-10v-70l46 18-46 18" fill="#ff5470" stroke="#33215e" stroke-width="5"/></g>`)),
  ],
  [
    "rumor-mill", "Rumor Mill",
    "Everyone writes one true thing and one invented one. Good luck.",
    "Cada quien escribe algo cierto y algo inventado. Suerte.",
    [4, 16], 15, 13, 1, "competitive", "#ff6f91",
    cover("#ff9671", "#d65d7a", times(5, (i) =>
      `<g transform="translate(${130 + i * 135} ${130 + ((i * 71) % 130)})"><rect x="-72" y="-46" width="144" height="92" rx="30" fill="${i % 2 ? "#ffe3d8" : "#fff"}"/><path d="M-30 40l-14 44 50-42z" fill="${i % 2 ? "#ffe3d8" : "#fff"}"/><path d="M-40-12h80M-40 12h48" stroke="#7a2e4d" stroke-width="10" stroke-linecap="round"/></g>`)),
  ],
  [
    "lantern-lake", "Lantern Lake",
    "Guide the lights home together before the wind picks up.",
    "Lleven las luces a casa antes de que se levante el viento.",
    [2, 4], 12, 6, 1, "cooperative", "#ffcf56",
    cover("#1d2b64", "#16487a", times(8, (i) =>
      `<g transform="translate(${70 + i * 95} ${110 + ((i * 113) % 220)}) scale(${0.7 + (i % 3) * 0.25})"><circle r="70" fill="#ffcf56" opacity=".18"/><path d="M-26-34h52l8 60h-68z" fill="#ffcf56"/><path d="M-12-20h24l4 34h-32z" fill="#fff3c4"/></g>`)),
  ],
  [
    "cable-car-chaos", "Cable Car Chaos",
    "Two teams, two cable cars, one very old motor.",
    "Dos equipos, dos teleféricos y un motor muy viejo.",
    [4, 8], 15, 10, 2, "teams", "#ef476f",
    cover("#bfe6f2", "#ffffff",
      `<path d="M40 400L220 140l160 260zM330 400L560 90l220 310z" fill="#6f93a8"/><path d="M220 140l-46 66 46 22 40-22zM560 90l-60 80 62 30 52-32z" fill="#fff"/><path d="M0 90L800 190" stroke="#27323f" stroke-width="7"/>${times(2, (i) => `<g transform="translate(${270 + i * 290} ${124 + i * 36})"><path d="M0 0v46" stroke="#27323f" stroke-width="8"/><rect x="-66" y="44" width="132" height="92" rx="20" fill="${i ? "#2450f0" : "#ef476f"}"/><path d="M-46 62h38v34h-38zM8 62h38v34H8z" fill="#fff6d6"/></g>`)}`),
  ],
  [
    "after-hours", "After Hours",
    "The office is empty. Somebody took the good stapler.",
    "La oficina está vacía. Alguien se llevó la abrochadora buena.",
    [5, 12], 30, 18, 2, "competitive", "#9bd64a",
    cover("#1b2130", "#2c3548",
      `<path d="M170 60h460v350H170z" fill="#39445c"/>${times(20, (i) => `<path d="M${200 + (i % 5) * 84} ${85 + Math.floor(i / 5) * 78}h58v48h-58z" fill="${[3, 7, 11, 18].includes(i) ? "#ffe27a" : "#222b3e"}"/>`)}<path d="M400 410l150-90 24 14-60 76z" fill="#9bd64a" opacity=".85"/>`),
  ],
];

const BEST_AGES: Record<string, [number, number]> = {
  "mango-rush": [6, 35],
  "signal-lost": [18, 45],
  "tiny-monarchs": [18, 55],
  "midnight-bakery": [25, 75],
  "after-hours": [25, 65],
  "lantern-lake": [6, 13],
};
const TAGS: Record<string, string[]> = {
  "mango-rush": ["action", "chaotic", "react-fast", "quick-break"],
  "paper-planes": ["action", "relaxed", "funny", "quick-break"],
  "midnight-bakery": ["action", "chaotic", "talk-a-lot"],
  "signal-lost": ["words", "tense", "bluff", "deduce"],
  "tiny-monarchs": ["board", "negotiate", "main-event"],
  "rumor-mill": ["words", "funny", "bluff", "icebreaker"],
  "lantern-lake": ["puzzle", "relaxed"],
  "cable-car-chaos": ["action", "chaotic", "funny", "talk-a-lot"],
  "after-hours": ["tense", "bluff", "deduce", "main-event"],
  housemates: ["board", "relaxed", "deduce", "icebreaker"],
  sands: ["cards", "tense", "push-your-luck", "quick-break"],
};
const EVEN_ONLY = ["cable-car-chaos"];
const NEED_MUTE = ["signal-lost", "after-hours"];

const makeSamples = (): Game[] => [
  ...madeUp().map(
    (
      [slug, title, tagline, es, [min, max], minutes, age, experience, style, accent, picture],
      i
    ) => ({ slug, title, tagline, es, min, max, minutes, age, experience, style, accent, picture, day: 10 + i })
  ),
  {
    slug: "housemates", title: "Housemates", min: 2, max: 4, minutes: 10, age: 10, experience: 1,
    tagline: "Decorate one flat together while each of you hides your own wishes.",
    es: "Decoren juntos un departamento mientras cada quien esconde sus deseos.",
    style: "competitive" as const, accent: "#ffab8f", picture: "/art/housemates-cover.webp", day: 24,
  },
  {
    slug: "sands", title: "Sands of Time", min: 2, max: 8, minutes: 5, age: 10, experience: 1,
    tagline: "Take turns to keep a brass astrolabe in balance.",
    es: "Por turnos, mantengan en equilibrio un astrolabio de bronce.",
    style: "cooperative" as const, accent: "#ecc870", picture: "/art/sands-cover.webp", day: 25,
  },
].map((g) =>
  completeGame({
    id: `sample-${g.slug}`,
    slug: g.slug,
    title: g.title,
    tagline: g.tagline,
    description: g.tagline,
    translations: { es: { tagline: g.es, description: g.es } satisfies GameTranslation },
    accent_color: g.accent,
    thumbnail_url: g.picture,
    min_players: g.min,
    max_players: g.max,
    ideal_duration_mins: g.minutes,
    min_age: g.age,
    experience: g.experience,
    play_style: g.style,
    best_age_from: BEST_AGES[g.slug]?.[0] ?? g.age,
    best_age_to: BEST_AGES[g.slug]?.[1] ?? 99,
    tags: TAGS[g.slug] ?? [],
    even_players: EVEN_ONLY.includes(g.slug),
    needs_mute: NEED_MUTE.includes(g.slug),
    sync_type: "multiplayer_ngo",
    // Every sample starts Abyssal Relics, so a whole queue can be tried
    r2_base_url: "/builds/abyssal-relics",
    build_file_prefix: "Build",
    ads_mode: "inherit",
    is_published: true,
    created_at: `2026-12-${g.day}T00:00:00.000Z`,
  })
);

/** Two games on their way, in their real art, and nine that do not exist. */
export const SAMPLE_GAMES: Game[] = HAS_SAMPLE_GAMES ? makeSamples() : [];

const ids = (...slugs: string[]) => slugs.map((slug) => `sample-${slug}`);

/** Made-up habits, so every row has something to show. */
export const SAMPLE_SHELF: Shelf = {
  top: [
    ...ids("rumor-mill", "mango-rush"),
    "11111111-1111-4111-8111-111111111101",
    ...ids("signal-lost", "midnight-bakery", "cable-car-chaos", "sands"),
  ],
  mine: ids("rumor-mill", "midnight-bakery", "paper-planes"),
  favorites: [],
  usual_players: 5,
};
