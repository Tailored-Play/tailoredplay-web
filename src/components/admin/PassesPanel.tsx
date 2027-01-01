"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  createPromoCode,
  findPeople,
  giveGame,
  grantPass,
  listGameAccess,
  listPromoCodes,
  PLAN_TITLES,
  randomCode,
  revokePasses,
  setDiscount,
  setPromoCodeActive,
  setPromoCodeStacks,
  takeGameBack,
} from "@/lib/passes";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { getGames } from "@/lib/store/platform-store";
import { Game, GameAccess, Person, PlanType, PromoCode } from "@/types/database";

const PLANS = Object.entries(PLAN_TITLES) as Array<[PlanType, string]>;
const inputClass = "field font-normal";
const buttonClass = "btn btn-small";

const EMPTY_CODE = {
  code: "",
  percent: "50",
  plan: "" as PlanType | "",
  maxUses: "",
  lastDay: "",
  note: "",
  stacks: false,
};

/** Promo codes, and games, free passes or discounts for chosen people. */
export function PassesPanel({ onChanged }: { onChanged: () => void }) {
  const isOnline = isSupabaseConfigured();
  const [codes, setCodes] = useState<PromoCode[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [games, setGames] = useState<Game[]>([]);
  const [access, setAccess] = useState<GameAccess[] | null>(null);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState(EMPTY_CODE);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async (search: string) => {
    const [nextCodes, nextPeople, nextGames, nextAccess] = await Promise.all([
      listPromoCodes(),
      findPeople(search),
      getGames(true),
      listGameAccess(),
    ]);
    setGames(nextGames);
    setAccess(nextAccess);
    setCodes(nextCodes);
    setPeople(nextPeople);
  }, []);

  useEffect(() => {
    if (!isOnline) return;
    const timer = setTimeout(() => {
      load(query).catch((e: Error) => setMessage(e.message));
    }, 300);
    return () => clearTimeout(timer);
  }, [isOnline, load, query]);

  const act = async (action: () => Promise<void>, done: string) => {
    try {
      await action();
      await load(query);
      setMessage(done);
      onChanged();
    } catch (e) {
      const text = (e as Error).message;
      setMessage(
        text.includes("promo_codes_code_key") ? "This code already exists." : text
      );
    }
  };

  const handleCreateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = draft.code.trim().toUpperCase();
    await act(async () => {
      await createPromoCode({
        code,
        percent_off: Number(draft.percent),
        plan_type: draft.plan || null,
        max_uses: draft.maxUses ? Number(draft.maxUses) : null,
        // Valid until the end of the chosen day, in the admin's time zone
        expires_at: draft.lastDay
          ? new Date(`${draft.lastDay}T23:59:59`).toISOString()
          : null,
        note: draft.note.trim(),
        // A database without migration 009 lacks this column, and "no" is its default
        ...(draft.stacks && { stacks_with_sale: true }),
      });
      setDraft(EMPTY_CODE);
    }, `Code ${code} is ready.`);
  };

  if (!isOnline) {
    return (
      <p className="card">
        Promo codes and passes for chosen people need the online database.
        Connect Supabase to use them.
      </p>
    );
  }

  const isFree = draft.percent === "100";

  return (
    <div className="space-y-6">
      {message && (
        <p
          role="status"
          className="rounded-2xl bg-sun px-4 py-3 font-semibold"
        >
          {message}
        </p>
      )}

      <section className="card">
        <h2 className="text-2xl">Promo codes</h2>
        <form
          onSubmit={handleCreateCode}
          className="mt-4 grid gap-4 font-semibold sm:grid-cols-2"
        >
          <label>
            Code
            <span className="mt-1 flex gap-2">
              <input
                required
                pattern="[A-Za-z0-9\-]{4,32}"
                title="4 to 32 letters, numbers or hyphens"
                value={draft.code}
                onChange={(e) => setDraft({ ...draft, code: e.target.value })}
                className={`${inputClass} uppercase`}
              />
              <button
                type="button"
                onClick={() => setDraft({ ...draft, code: randomCode() })}
                className={buttonClass}
              >
                Random
              </button>
            </span>
          </label>
          <label>
            Discount in % (100 is free)
            <input
              required
              type="number"
              min={1}
              max={100}
              value={draft.percent}
              onChange={(e) => setDraft({ ...draft, percent: e.target.value })}
              className={`${inputClass} mt-1`}
            />
          </label>
          <label>
            Pass
            <select
              required={isFree}
              value={draft.plan}
              onChange={(e) =>
                setDraft({ ...draft, plan: e.target.value as PlanType | "" })
              }
              className={`${inputClass} mt-1`}
            >
              <option value="">{isFree ? "Choose a pass" : "Any pass"}</option>
              {PLANS.map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <label>
            How many people can use it (empty: no limit)
            <input
              type="number"
              min={1}
              value={draft.maxUses}
              onChange={(e) => setDraft({ ...draft, maxUses: e.target.value })}
              className={`${inputClass} mt-1`}
            />
          </label>
          <label>
            Last day (empty: no end)
            <input
              type="date"
              value={draft.lastDay}
              onChange={(e) => setDraft({ ...draft, lastDay: e.target.value })}
              className={`${inputClass} mt-1`}
            />
          </label>
          <label>
            Note for yourself
            <input
              value={draft.note}
              maxLength={200}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
              className={`${inputClass} mt-1`}
            />
          </label>
          <label className="flex min-h-11 items-center gap-2 sm:col-span-2">
            <input
              type="checkbox"
              checked={draft.stacks}
              onChange={(e) => setDraft({ ...draft, stacks: e.target.checked })}
              className="h-5 w-5 accent-play"
            />
            Also works on top of a sale price
          </label>
          <button
            type="submit"
            className="btn btn-play sm:col-span-2 sm:justify-self-start"
          >
            Create code
          </button>
        </form>

        <ul className="mt-5 space-y-2">
          {codes.map((c) => (
            <li
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-mist px-4 py-3"
            >
              <span>
                <strong className="text-lg">{c.code}</strong>{" "}
                {c.percent_off === 100 ? "Free" : `${c.percent_off}% off`},{" "}
                {c.plan_type ? PLAN_TITLES[c.plan_type] : "any pass"}
                {c.stacks_with_sale && ", on top of sales"}
                <span className="mt-0.5 block text-ink-soft">
                  Used {c.uses}
                  {c.max_uses ? ` of ${c.max_uses}` : ""}
                  {c.expires_at &&
                    `, until ${new Date(c.expires_at).toLocaleDateString()}`}
                  {c.note && `. ${c.note}`}
                </span>
              </span>
              <span className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    act(
                      () => setPromoCodeStacks(c.id, !c.stacks_with_sale),
                      `Code ${c.code} ${c.stacks_with_sale ? "no longer works" : "now works"} on top of sales.`
                    )
                  }
                  className={buttonClass}
                >
                  {c.stacks_with_sale ? "Stop stacking with sales" : "Stack with sales"}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    act(
                      () => setPromoCodeActive(c.id, !c.is_active),
                      `Code ${c.code} is ${c.is_active ? "off" : "on"}.`
                    )
                  }
                  className={buttonClass}
                >
                  {c.is_active ? "Turn off" : "Turn on"}
                </button>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2 className="text-2xl">Chosen people</h2>
        <label className="mt-3 block font-semibold">
          Search by email or name
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className={`${inputClass} mt-1`}
          />
        </label>
        <p className="mt-2 text-ink-soft">
          Someone who has not visited yet will not appear. Send them a code
          instead.
        </p>
        <ul className="mt-4 space-y-2">
          {people.map((p) => (
            <PersonRow key={`${p.id}-${p.percent_off}`} person={p} games={games} access={access} act={act} />
          ))}
        </ul>
        {access !== null && access.length > 0 && (
          <>
            <h3 className="mt-6 text-xl">Who has which game</h3>
            <ul className="mt-2 space-y-1.5">
              {games.flatMap((game) => {
                const names = access.filter((a) => a.game_id === game.id).map((a) => a.username);
                return names.length ? (
                  <li key={game.id}>
                    <strong>{game.title}</strong> ({names.length}): {names.join(", ")}
                  </li>
                ) : [];
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

function PersonRow({
  person,
  games,
  access,
  act,
}: {
  person: Person;
  games: Game[];
  access: GameAccess[] | null;
  act: (action: () => Promise<void>, done: string) => Promise<void>;
}) {
  const [plan, setPlan] = useState<PlanType>("pro_monthly");
  const [discount, setDiscountDraft] = useState(String(person.percent_off ?? 0));
  const name = person.email ?? person.username;
  const own = games.filter((g) => access?.some((a) => a.user_id === person.id && a.game_id === g.id));
  const others = games.filter((g) => !own.includes(g));
  const [gameId, setGameId] = useState("");
  const chosen = others.find((g) => g.id === gameId) ?? others[0];

  return (
    <li className="rounded-2xl bg-mist px-4 py-3">
      <strong className="text-lg">{person.username}</strong>{" "}
      {person.email ?? "guest, no email"}
      <span className="block text-ink-soft">
        {person.active_plan_type && person.ad_free_until
          ? `${PLAN_TITLES[person.active_plan_type]} until ${new Date(person.ad_free_until).toLocaleDateString()}`
          : "No pass"}
      </span>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <select
          aria-label={`Pass for ${name}`}
          value={plan}
          onChange={(e) => setPlan(e.target.value as PlanType)}
          className={`${inputClass} w-auto!`}
        >
          {PLANS.map(([id, title]) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() =>
            act(() => grantPass(person.id, plan), `${name} got a free pass.`)
          }
          className={buttonClass}
        >
          Give free
        </button>
        {person.active_plan_type && (
          <button
            type="button"
            onClick={() => {
              if (window.confirm(`Remove every pass from ${name}?`)) {
                void act(() => revokePasses(person.id), `Removed from ${name}.`);
              }
            }}
            className={buttonClass}
          >
            Remove passes
          </button>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void act(
              () => setDiscount(person.id, Number(discount)),
              `Discount for ${name}: ${Number(discount)}%.`
            );
          }}
          className="flex items-center gap-2"
        >
          <input
            aria-label={`Discount in percent for ${name}`}
            type="number"
            required
            min={0}
            max={99}
            value={discount}
            onChange={(e) => setDiscountDraft(e.target.value)}
            className={`${inputClass} w-20!`}
          />
          <button type="submit" className={buttonClass}>
            Set % off
          </button>
        </form>
      </div>
      {access !== null && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {chosen && (
            <>
              <select
                aria-label={`Game for ${name}`}
                value={chosen.id}
                onChange={(e) => setGameId(e.target.value)}
                className={`${inputClass} w-auto!`}
              >
                {others.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title} ({!g.is_published ? "hidden" : g.coming_soon ? "coming soon" : "open to everyone"})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => act(() => giveGame(person.id, chosen.id), `${name} can now host ${chosen.title}.`)}
                className={buttonClass}
              >
                Give game
              </button>
            </>
          )}
          {own.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => act(() => takeGameBack(person.id, g.id), `${name} can no longer host ${g.title}.`)}
              className={buttonClass}
            >
              Take back {g.title}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}
