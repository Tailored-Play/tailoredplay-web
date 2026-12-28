"use client";

import { useLang } from "@/lib/i18n";
import { ANY_GROUP, Group } from "@/lib/showcase";
import { PlayStyle } from "@/types/database";

const SIZES = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16];
const MINUTES = [10, 15, 30, 45, 60, 90, 120];

/** Asks about the group, in the words people use. */
export function GroupFinder({
  group,
  onChange,
}: {
  group: Group;
  onChange: (group: Group) => void;
}) {
  const { t } = useLang();
  const set = (update: Partial<Group>) => onChange({ ...group, ...update });
  const isAny = !Object.values(group).some(Boolean);

  return (
    <form
      aria-label={t("Find games for your group", "Buscá juegos para tu grupo")}
      onSubmit={(e) => e.preventDefault()}
      className="mt-8 rounded-3xl bg-sun p-5 sm:p-6"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Choice
          label={t("How many are you?", "¿Cuántos son?")}
          any={t("Any number", "Cualquier cantidad")}
          value={group.players}
          options={SIZES.map((n) => [
            n,
            n === 1 ? t("Just me", "Solo yo") : t(`${n} players`, `${n} jugadores`),
          ])}
          onChange={(players) => set({ players })}
        />
        <Choice
          label={t("How much time?", "¿Cuánto tiempo hay?")}
          any={t("Any length", "Cualquier duración")}
          value={group.minutes}
          options={MINUTES.map((n) => [n, `${n} min`])}
          onChange={(minutes) => set({ minutes })}
        />
        <Choice
          label={t("Used to games?", "¿Suelen jugar?")}
          any={t("Any group", "Cualquier grupo")}
          value={group.experience}
          options={[
            [1, t("Some never play", "Hay quien nunca juega")],
            [2, t("Everyone plays a bit", "Todos juegan algo")],
            [3, t("We play a lot", "Jugamos mucho")],
          ]}
          onChange={(experience) => set({ experience })}
        />
        <Choice
          label={t("Who is the youngest?", "¿Quién es el menor?")}
          any={t("Any age", "Cualquier edad")}
          value={group.age}
          options={[
            [6, t("6 to 9 years old", "De 6 a 9 años")],
            [10, t("10 to 12 years old", "De 10 a 12 años")],
            [13, t("13 to 17 years old", "De 13 a 17 años")],
            [18, t("All adults", "Todos adultos")],
          ]}
          onChange={(age) => set({ age })}
        />
        <Choice<PlayStyle>
          label={t("Against or together?", "¿Rivales o equipo?")}
          any={t("Either", "Cualquiera")}
          value={group.style}
          options={[
            ["competitive", t("Everyone for themselves", "Todos contra todos")],
            ["teams", t("In teams", "Por equipos")],
            ["cooperative", t("All together", "Todos juntos")],
          ]}
          onChange={(style) => set({ style })}
        />
      </div>
      {!isAny && (
        <button type="button" onClick={() => onChange(ANY_GROUP)} className="btn btn-small mt-5">
          {t("Clear and show every game", "Limpiar y ver todos")}
        </button>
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
    <label className="field-label mb-0">
      {label}
      <select
        value={value ?? ""}
        onChange={(e) =>
          onChange(options.find(([option]) => String(option) === e.target.value)?.[0] ?? null)
        }
        className="field mt-1 font-normal"
      >
        <option value="">{any}</option>
        {options.map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
