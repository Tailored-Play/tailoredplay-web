"use client";

import { useState } from "react";
import { ChevronDown, Dices, ListPlus } from "lucide-react";
import { Slider } from "@/components/games/Slider";
import { useLang } from "@/lib/i18n";
import {
  AGE_STOPS,
  ANY_GROUP,
  Group,
  MINUTE_STOPS,
  OLDEST,
  PLAYER_STOPS,
} from "@/lib/showcase";
import { GameTag, PlayStyle, TagCategory } from "@/types/database";

const LAST_AGE = AGE_STOPS.length - 1;
/** The closest position to a value, also for searches saved with other stops. */
const position = (stops: number[], value: number) => {
  const next = stops.findIndex((stop) => stop >= value);
  return next === -1 ? stops.length - 1 : next;
};

/** Asks about the group in one glance, then makes a queue or picks one game. */
export function GroupFinder({
  group,
  tags,
  onChange,
  onMakeQueue,
  onRandom,
  canPlay,
}: {
  group: Group;
  /** The tags to choose from. None hides the choice. */
  tags: GameTag[];
  onChange: (group: Group) => void;
  onMakeQueue: () => void;
  onRandom: () => void;
  /** False when no game fits. */
  canPlay: boolean;
}) {
  const { lang, t } = useLang();
  const [isTagsOpen, setIsTagsOpen] = useState(false);
  const set = (update: Partial<Group>) => onChange({ ...group, ...update });
  const isAny = !Object.values(group).some(Boolean);

  const tagName = (tag: GameTag) => (lang === "es" && tag.name_es) || tag.name;
  const chosen = tags.filter((tag) => group.tags?.includes(tag.slug));
  const toggleTag = (slug: string) => {
    const others = chosen.map((tag) => tag.slug).filter((other) => other !== slug);
    const next = others.length < chosen.length ? others : [...others, slug];
    set({ tags: next.length ? next : null });
  };
  const categories: Array<[TagCategory, string]> = [
    ["type", t("Type", "Tipo")],
    ["mood", t("Mood", "Ambiente")],
    ["activity", t("What you do", "Qué se hace")],
    ["occasion", t("Good for", "Ideal para")],
  ];

  const from = group.ages ? position(AGE_STOPS, group.ages[0]) : 0;
  const to = group.ages ? position(AGE_STOPS, group.ages[1]) : LAST_AGE;
  const age = (i: number) => (i === LAST_AGE ? `${AGE_STOPS[i]}+` : String(AGE_STOPS[i]));
  const setAges = ([a, b]: number[]) =>
    set({
      ages:
        a === 0 && b === LAST_AGE
          ? null
          : [AGE_STOPS[a], b === LAST_AGE ? OLDEST : AGE_STOPS[b]],
    });

  // On these two, the first position means "any"
  const single = (
    label: string,
    stops: number[],
    value: number | null,
    text: string,
    pick: (value: number | null) => void
  ) => (
    <Slider
      label={label}
      text={text}
      max={stops.length}
      values={[value ? position(stops, value) + 1 : 0]}
      names={[[label, text]]}
      onChange={([i]) => pick(i === 0 ? null : stops[i - 1])}
    />
  );

  return (
    <form
      aria-label={t("Find games for your group", "Buscá juegos para tu grupo")}
      onSubmit={(e) => e.preventDefault()}
      className="mt-6 rounded-3xl bg-stage p-5"
    >
      <div className="grid gap-x-10 gap-y-3 md:grid-cols-3">
        {single(
          t("Players", "Jugadores"),
          PLAYER_STOPS,
          group.players,
          group.players ? String(group.players) : t("Any number", "Cualquier cantidad"),
          (players) => set({ players })
        )}
        {single(
          t("Time to play", "Tiempo para jugar"),
          MINUTE_STOPS,
          group.minutes,
          group.minutes ? `${group.minutes} min` : t("Any length", "Cualquier duración"),
          (minutes) => set({ minutes })
        )}
        <Slider
          label={t("Ages", "Edades")}
          text={
            !group.ages
              ? t("Any age", "Cualquier edad")
              : from === to
                ? age(from)
                : t(`${age(from)} to ${age(to)}`, `${age(from)} a ${age(to)}`)
          }
          max={LAST_AGE}
          values={[from, to]}
          names={[
            [t("Youngest", "Menor"), age(from)],
            [t("Oldest", "Mayor"), age(to)],
          ]}
          onChange={setAges}
        />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Choice
          label={t("Game experience", "Experiencia con juegos")}
          any={t("Any experience", "Cualquier experiencia")}
          value={group.experience}
          options={[
            [1, t("Some never play", "Hay quien nunca juega")],
            [2, t("Everyone plays a bit", "Todos juegan algo")],
            [3, t("We play a lot", "Jugamos mucho")],
          ]}
          onChange={(experience) => set({ experience })}
        />
        <Choice<PlayStyle>
          label={t("Rivals or teammates", "Rivales o equipo")}
          any={t("Rivals or teammates", "Rivales o equipo")}
          value={group.style}
          options={[
            ["competitive", t("Everyone for themselves", "Todos contra todos")],
            ["teams", t("In teams", "Por equipos")],
            ["cooperative", t("All together", "Todos juntos")],
          ]}
          onChange={(style) => set({ style })}
        />
        {tags.length > 0 && (
          <button
            type="button"
            aria-expanded={isTagsOpen}
            aria-controls="tag-choice"
            onClick={() => setIsTagsOpen(!isTagsOpen)}
            className="field flex w-auto max-w-full items-center gap-2 text-left"
          >
            <span className="max-w-56 truncate">
              {chosen.length
                ? chosen.map(tagName).join(", ")
                : t("Any kind of game", "Cualquier tipo de juego")}
            </span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 ${isTagsOpen ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
        )}
        {!isAny && (
          <button
            type="button"
            onClick={() => onChange(ANY_GROUP)}
            className="min-h-11 px-2 font-semibold underline underline-offset-4"
          >
            {t("Clear", "Limpiar")}
          </button>
        )}
        <div className="flex flex-wrap gap-3 md:ml-auto">
          <button type="button" disabled={!canPlay} onClick={onRandom} className="btn">
            <Dices className="h-5 w-5" aria-hidden="true" />
            {t("Random game", "Juego al azar")}
          </button>
          <button type="button" disabled={!canPlay} onClick={onMakeQueue} className="btn btn-play">
            <ListPlus className="h-5 w-5" aria-hidden="true" />
            {t("Make me a queue", "Armame una lista")}
          </button>
        </div>
      </div>
      {isTagsOpen && tags.length > 0 && (
        <div id="tag-choice" className="mt-4 flex flex-wrap gap-x-8 gap-y-3 rounded-2xl bg-surface p-4">
          {categories
            .filter(([category]) => tags.some((tag) => tag.category === category))
            .map(([category, name]) => (
              <div key={category} role="group" aria-labelledby={`tags-${category}`}>
                <p id={`tags-${category}`} className="text-[0.9375rem] font-semibold">
                  {name}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {tags
                    .filter((tag) => tag.category === category)
                    .map((tag) => (
                      <button
                        key={tag.id}
                        type="button"
                        aria-pressed={chosen.includes(tag)}
                        onClick={() => toggleTag(tag.slug)}
                        className="min-h-9 rounded-full bg-mist px-3.5 font-semibold hover:bg-line aria-pressed:bg-piece aria-pressed:text-white"
                      >
                        {tagName(tag)}
                      </button>
                    ))}
                </div>
              </div>
            ))}
        </div>
      )}
    </form>
  );
}

function Choice<T extends string | number>({
  label,
  any,
  value,
  options,
  onChange,
}: {
  label: string;
  any: string;
  value: T | null;
  options: Array<[T, string]>;
  onChange: (value: T | null) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value ?? ""}
      onChange={(e) =>
        onChange(options.find(([option]) => String(option) === e.target.value)?.[0] ?? null)
      }
      className="field w-auto max-w-full"
    >
      <option value="">{any}</option>
      {options.map(([option, text]) => (
        <option key={option} value={option}>
          {text}
        </option>
      ))}
    </select>
  );
}
