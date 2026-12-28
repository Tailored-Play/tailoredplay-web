"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  createPromoCode,
  findPeople,
  grantPass,
  listPromoCodes,
  PLAN_TITLES,
  randomCode,
  revokePasses,
  setDiscount,
  setPromoCodeActive,
} from "@/lib/passes";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { Person, PlanType, PromoCode } from "@/types/database";

const PLANS = Object.entries(PLAN_TITLES) as Array<[PlanType, string]>;
const inputClass =
  "min-h-11 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-white focus:border-indigo-500 focus:outline-none";
const buttonClass =
  "min-h-11 rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs font-semibold text-slate-200 hover:border-indigo-500 hover:text-white";

const EMPTY_CODE = {
  code: "",
  percent: "50",
  plan: "" as PlanType | "",
  maxUses: "",
  lastDay: "",
  note: "",
};

/** Promo codes, and free passes or discounts for chosen people. */
export function PassesPanel({ onChanged }: { onChanged: () => void }) {
  const isOnline = isSupabaseConfigured();
  const [codes, setCodes] = useState<PromoCode[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState(EMPTY_CODE);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async (search: string) => {
    const [nextCodes, nextPeople] = await Promise.all([
      listPromoCodes(),
      findPeople(search),
    ]);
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
      });
      setDraft(EMPTY_CODE);
    }, `Code ${code} is ready.`);
  };

  if (!isOnline) {
    return (
      <p className="rounded-3xl border border-slate-800 bg-slate-900/90 p-6 text-sm text-slate-300">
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
          className="rounded-xl border border-indigo-500/30 bg-indigo-950/40 px-4 py-3 text-xs font-semibold text-slate-100"
        >
          {message}
        </p>
      )}

      <section className="rounded-3xl border border-slate-800 bg-slate-900/90 p-6">
        <h2 className="text-base font-bold text-white">Promo codes</h2>
        <form
          onSubmit={handleCreateCode}
          className="mt-4 grid gap-3 text-xs font-semibold text-slate-300 sm:grid-cols-2"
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
              className={`${inputClass} mt-1 scheme-dark`}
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
          <button
            type="submit"
            className="min-h-11 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white hover:bg-indigo-500 sm:col-span-2"
          >
            Create code
          </button>
        </form>

        <ul className="mt-5 space-y-2">
          {codes.map((c) => (
            <li
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/70 px-4 py-3 text-xs text-slate-300"
            >
              <span>
                <strong className="font-mono text-sm text-white">{c.code}</strong>{" "}
                {c.percent_off === 100 ? "Free" : `${c.percent_off}% off`},{" "}
                {c.plan_type ? PLAN_TITLES[c.plan_type] : "any pass"}
                <span className="mt-0.5 block text-slate-400">
                  Used {c.uses}
                  {c.max_uses ? ` of ${c.max_uses}` : ""}
                  {c.expires_at &&
                    `, until ${new Date(c.expires_at).toLocaleDateString()}`}
                  {c.note && `. ${c.note}`}
                </span>
              </span>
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
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-3xl border border-slate-800 bg-slate-900/90 p-6">
        <h2 className="text-base font-bold text-white">Chosen people</h2>
        <label className="mt-3 block text-xs font-semibold text-slate-300">
          Search by email or name
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className={`${inputClass} mt-1`}
          />
        </label>
        <p className="mt-2 text-xs text-slate-400">
          Someone who has not visited yet will not appear. Send them a code
          instead.
        </p>
        <ul className="mt-4 space-y-2">
          {people.map((p) => (
            <PersonRow key={`${p.id}-${p.percent_off}`} person={p} act={act} />
          ))}
        </ul>
      </section>
    </div>
  );
}

function PersonRow({
  person,
  act,
}: {
  person: Person;
  act: (action: () => Promise<void>, done: string) => Promise<void>;
}) {
  const [plan, setPlan] = useState<PlanType>("pro_monthly");
  const [discount, setDiscountDraft] = useState(String(person.percent_off ?? 0));
  const name = person.email ?? person.username;

  return (
    <li className="rounded-2xl border border-slate-800 bg-slate-950/70 px-4 py-3 text-xs text-slate-300">
      <strong className="text-sm text-white">{person.username}</strong>{" "}
      {person.email ?? "guest, no email"}
      <span className="block text-slate-400">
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
    </li>
  );
}
