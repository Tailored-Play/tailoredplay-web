"use client";

import React, { useState } from "react";
import { percentOff, PLAN_TITLES, todayInArgentina } from "@/lib/passes";
import { updateMonetizationSettings } from "@/lib/store/platform-store";
import { MonetizationSettings } from "@/types/database";

const PLANS = [
  {
    title: PLAN_TITLES.party_pass_24h,
    available: "plan_party_pass_enabled",
    price: "party_pass_price_ars",
    column: "party_pass",
    rewards: "plan_party_pass_grants_rewarded_free",
  },
  {
    title: PLAN_TITLES.pro_monthly,
    available: "plan_pro_monthly_enabled",
    price: "pro_monthly_price_ars",
    column: "pro_monthly",
    rewards: "plan_pro_monthly_grants_rewarded_free",
  },
  {
    title: PLAN_TITLES.lifetime,
    available: "plan_lifetime_enabled",
    price: "lifetime_price_ars",
    column: "lifetime",
    rewards: "plan_lifetime_grants_rewarded_free",
  },
] as const;

/** The discount a new sale starts with, to be changed before saving. */
const FIRST_DISCOUNT = 20;
const salePrice = (price: number, percent: number) =>
  Math.max(1, Math.floor((price * (100 - percent)) / 100));

/** Prices, sales and which passes people can buy. Saved together, never while typing. */
export function PlanSettings({
  monetization,
  onSaved,
}: {
  monetization: MonetizationSettings;
  onSaved: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<Partial<MonetizationSettings>>({});
  const [message, setMessage] = useState<string | null>(null);
  const values = { ...monetization, ...draft };

  const change = (update: Partial<MonetizationSettings>) => {
    setDraft((prev) => ({ ...prev, ...update }));
    setMessage(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateMonetizationSettings(draft);
      await onSaved();
      setDraft({});
      setMessage("Saved.");
    } catch (err) {
      setMessage(`Not saved: ${(err as Error).message}`);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="card"
    >
      <h2 className="text-2xl">Passes</h2>
      <p className="mt-1 text-ink-soft">
        Each pass is one payment in pesos through Mercado Pago, with no renewal.
      </p>
      <div className="mt-4 space-y-3">
        {PLANS.map((plan) => (
          <section
            key={plan.price}
            aria-label={plan.title}
            className="rounded-2xl bg-mist p-4"
          >
            <h3 className="text-lg font-bold">
              {plan.title}
            </h3>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={values[plan.available]}
                onChange={(e) => change({ [plan.available]: e.target.checked })}
                className="h-5 w-5 accent-play"
              />
              Available to buy
            </label>
            <label className="block font-semibold">
              Price in ARS
              <input
                type="number"
                required
                min={1}
                step={1}
                value={values[plan.price] || ""}
                onChange={(e) => change({ [plan.price]: Number(e.target.value) })}
                className="field mt-1 font-normal"
              />
            </label>
            <SaleFields
              price={values[plan.price]}
              sale={{
                price: values[`${plan.column}_sale_price_ars`] ?? null,
                startsOn: values[`${plan.column}_sale_starts_on`] ?? "",
                endsOn: values[`${plan.column}_sale_ends_on`] ?? "",
                showsPercent: values[`${plan.column}_sale_shows_percent`] ?? true,
              }}
              onChange={(sale) =>
                change({
                  [`${plan.column}_sale_price_ars`]: sale.price,
                  [`${plan.column}_sale_starts_on`]: sale.startsOn || null,
                  [`${plan.column}_sale_ends_on`]: sale.endsOn || null,
                  [`${plan.column}_sale_shows_percent`]: sale.showsPercent,
                })
              }
            />
            <label className="mt-1 flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={values[plan.rewards]}
                onChange={(e) => change({ [plan.rewards]: e.target.checked })}
                className="h-5 w-5 accent-play"
              />
              Gives in-game rewards without watching an ad
            </label>
          </section>
        ))}
      </div>
      <button
        type="submit"
        disabled={Object.keys(draft).length === 0}
        className="btn btn-play mt-4"
      >
        Save passes
      </button>
      {message && (
        <p role="status" className="mt-2 font-semibold">
          {message}
        </p>
      )}
    </form>
  );
}

interface Sale {
  /** Null when the pass is not on sale. */
  price: number | null;
  startsOn: string;
  endsOn: string;
  showsPercent: boolean;
}

/** The sale price and its discount are one number seen two ways: changing one changes the other. */
function SaleFields({
  price,
  sale,
  onChange,
}: {
  price: number;
  sale: Sale;
  onChange: (sale: Sale) => void;
}) {
  const set = (update: Partial<Sale>) => onChange({ ...sale, ...update });
  const today = todayInArgentina();
  const state =
    !sale.startsOn || !sale.endsOn
      ? "Choose both days. The shop shows them, as the law asks."
      : today < sale.startsOn
        ? "This sale has not started yet."
        : today > sale.endsOn
          ? "This sale is over. People pay the normal price."
          : "This sale runs today.";

  return (
    <>
      <label className="mt-1 flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          checked={sale.price !== null}
          onChange={(e) =>
            set(
              e.target.checked
                ? { price: salePrice(price, FIRST_DISCOUNT), startsOn: today, endsOn: "" }
                : { price: null, startsOn: "", endsOn: "" }
            )
          }
          className="h-5 w-5 accent-play"
        />
        On sale
      </label>
      {sale.price !== null && (
        <div className="grid grid-cols-2 gap-3">
          <label className="block font-semibold">
            Sale price in ARS
            <input
              type="number"
              required
              min={1}
              max={price - 1}
              step={1}
              value={sale.price || ""}
              onChange={(e) => set({ price: Number(e.target.value) })}
              className="field mt-1 font-normal"
            />
          </label>
          <label className="block font-semibold">
            Sale discount in %
            <input
              type="number"
              min={0}
              max={99}
              step={1}
              value={sale.price && price > sale.price ? percentOff(price, sale.price) : ""}
              onChange={(e) => set({ price: salePrice(price, Math.min(99, Number(e.target.value))) })}
              className="field mt-1 font-normal"
            />
          </label>
          <label className="block font-semibold">
            First day
            <input
              type="date"
              required
              value={sale.startsOn}
              onChange={(e) => set({ startsOn: e.target.value })}
              className="field mt-1 font-normal"
            />
          </label>
          <label className="block font-semibold">
            Last day
            <input
              type="date"
              required
              min={sale.startsOn}
              value={sale.endsOn}
              onChange={(e) => set({ endsOn: e.target.value })}
              className="field mt-1 font-normal"
            />
          </label>
          <p className="col-span-2 text-ink-soft">{state}</p>
          <label className="col-span-2 flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={sale.showsPercent}
              onChange={(e) => set({ showsPercent: e.target.checked })}
              className="h-5 w-5 accent-play"
            />
            Show the discount percentage in the shop
          </label>
        </div>
      )}
    </>
  );
}
