"use client";

import React, { useState } from "react";
import { PLAN_TITLES } from "@/lib/passes";
import { updateMonetizationSettings } from "@/lib/store/platform-store";
import { MonetizationSettings } from "@/types/database";

const PLANS = [
  {
    title: PLAN_TITLES.party_pass_24h,
    onSale: "plan_party_pass_enabled",
    price: "party_pass_price_ars",
    rewards: "plan_party_pass_grants_rewarded_free",
  },
  {
    title: PLAN_TITLES.pro_monthly,
    onSale: "plan_pro_monthly_enabled",
    price: "pro_monthly_price_ars",
    rewards: "plan_pro_monthly_grants_rewarded_free",
  },
  {
    title: PLAN_TITLES.lifetime,
    onSale: "plan_lifetime_enabled",
    price: "lifetime_price_ars",
    rewards: "plan_lifetime_grants_rewarded_free",
  },
] as const;

/** Prices and passes on sale. Saved together, never while typing. */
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
      className="rounded-3xl border border-slate-800 bg-slate-900/90 p-6"
    >
      <h2 className="text-base font-bold text-white">Passes on sale</h2>
      <p className="mt-1 text-xs text-slate-400">
        Each pass is one payment in pesos through Mercado Pago, with no renewal.
      </p>
      <div className="mt-4 space-y-3">
        {PLANS.map((plan) => (
          <fieldset
            key={plan.price}
            className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4 text-xs text-slate-300"
          >
            <legend className="px-1 text-sm font-bold text-white">
              {plan.title}
            </legend>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={values[plan.onSale]}
                onChange={(e) => change({ [plan.onSale]: e.target.checked })}
                className="h-5 w-5 accent-amber-400"
              />
              On sale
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
                className="mt-1 min-h-11 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-white focus:border-indigo-500 focus:outline-none"
              />
            </label>
            <label className="mt-1 flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={values[plan.rewards]}
                onChange={(e) => change({ [plan.rewards]: e.target.checked })}
                className="h-5 w-5 accent-amber-400"
              />
              Gives in-game rewards without watching an ad
            </label>
          </fieldset>
        ))}
      </div>
      <button
        type="submit"
        disabled={Object.keys(draft).length === 0}
        className="mt-4 min-h-11 w-full rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
      >
        Save passes
      </button>
      {message && (
        <p role="status" className="mt-2 text-xs font-semibold text-slate-200">
          {message}
        </p>
      )}
    </form>
  );
}
