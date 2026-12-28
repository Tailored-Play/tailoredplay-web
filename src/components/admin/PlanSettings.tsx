"use client";

import React, { useState } from "react";
import { percentOff, PLAN_TITLES } from "@/lib/passes";
import { updateMonetizationSettings } from "@/lib/store/platform-store";
import { MonetizationSettings } from "@/types/database";

const PLANS = [
  {
    title: PLAN_TITLES.party_pass_24h,
    available: "plan_party_pass_enabled",
    price: "party_pass_price_ars",
    sale: "party_pass_sale_price_ars",
    rewards: "plan_party_pass_grants_rewarded_free",
  },
  {
    title: PLAN_TITLES.pro_monthly,
    available: "plan_pro_monthly_enabled",
    price: "pro_monthly_price_ars",
    sale: "pro_monthly_sale_price_ars",
    rewards: "plan_pro_monthly_grants_rewarded_free",
  },
  {
    title: PLAN_TITLES.lifetime,
    available: "plan_lifetime_enabled",
    price: "lifetime_price_ars",
    sale: "lifetime_sale_price_ars",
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
              sale={values[plan.sale] ?? null}
              onChange={(sale) => change({ [plan.sale]: sale })}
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

/** The sale price and its discount are one number seen two ways: changing one changes the other. */
function SaleFields({
  price,
  sale,
  onChange,
}: {
  price: number;
  /** Null when the pass is not on sale. */
  sale: number | null;
  onChange: (sale: number | null) => void;
}) {
  return (
    <>
      <label className="mt-1 flex min-h-11 items-center gap-2">
        <input
          type="checkbox"
          checked={sale !== null}
          onChange={(e) => onChange(e.target.checked ? salePrice(price, FIRST_DISCOUNT) : null)}
          className="h-5 w-5 accent-play"
        />
        On sale
      </label>
      {sale !== null && (
        <div className="grid grid-cols-2 gap-3">
          <label className="block font-semibold">
            Sale price in ARS
            <input
              type="number"
              required
              min={1}
              max={price - 1}
              step={1}
              value={sale || ""}
              onChange={(e) => onChange(Number(e.target.value))}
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
              value={sale && price > sale ? percentOff(price, sale) : ""}
              onChange={(e) => onChange(salePrice(price, Math.min(99, Number(e.target.value))))}
              className="field mt-1 font-normal"
            />
          </label>
        </div>
      )}
    </>
  );
}
